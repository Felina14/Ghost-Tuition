import fc from 'fast-check';
import { HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT } from '../skeleton/constants';
import type { HandsOf, Landmark, LandmarkFrame, Point3, RequiredPartName } from '../skeleton/types/frame';

const coord = fc.double({ min: -1, max: 2, noNaN: true, noDefaultInfinity: true });
const z = fc.double({ min: -0.5, max: 0.5, noNaN: true, noDefaultInfinity: true });

export const landmark: fc.Arbitrary<Landmark> = fc.record({
  x: coord,
  y: coord,
  z,
  visibility: fc.double({ min: 0, max: 1, noNaN: true }),
});

const NO_PART = { detected: true, confidence: 1 } as const;
const PARTS: Record<RequiredPartName, { detected: boolean; confidence: number }> = {
  leftShoulder: NO_PART,
  rightShoulder: NO_PART,
  head: NO_PART,
  leftHand: NO_PART,
  rightHand: NO_PART,
};

/** Shoulder x-gap is at least 0.8 so that after aspect (>= 0.75) and scale (>= 0.1) the unit stays above the minimum. */
export const shoulderGap = fc.double({ min: 0.8, max: 1.5, noNaN: true });
export const aspectArb = fc.double({ min: 0.75, max: 2, noNaN: true });

/** A pose with valid, well-separated shoulders at indices 11 and 12. */
export const validPose: fc.Arbitrary<Landmark[]> = fc
  .tuple(fc.array(landmark, { minLength: 33, maxLength: 33 }), shoulderGap, landmark, fc.double({ min: -0.3, max: 0.3, noNaN: true }))
  .map(([pose, gap, base, dy]) => {
    const out = pose.slice();
    out[11] = { ...base, x: base.x, y: base.y, z: base.z };
    out[12] = { ...base, x: base.x + gap, y: base.y + dy, z: base.z };
    return out;
  });

/** A 21-landmark hand whose wrist to middle-MCP distance is at least 0.8. */
export const validHand: fc.Arbitrary<Landmark[]> = fc
  .tuple(fc.array(landmark, { minLength: 21, maxLength: 21 }), landmark, shoulderGap)
  .map(([pts, base, gap]) => {
    const out = pts.slice();
    out[0] = base;
    out[9] = { ...base, x: base.x + gap };
    return out;
  });

export const faceArb: fc.Arbitrary<Landmark[]> = fc.array(landmark, { minLength: 4, maxLength: 12 });

function optional<T>(a: fc.Arbitrary<T>): fc.Arbitrary<T | undefined> {
  return fc.option(a, { nil: undefined });
}

function build(
  aspect: number,
  pose: Landmark[] | undefined,
  left: Landmark[] | undefined,
  right: Landmark[] | undefined,
  face: Landmark[] | undefined,
): LandmarkFrame {
  const hands: HandsOf<Landmark> | undefined =
    left || right ? { ...(left ? { left } : {}), ...(right ? { right } : {}) } : undefined;
  return {
    t: 0,
    aspect,
    confidence: 1,
    lowConfidence: false,
    parts: PARTS,
    ...(pose ? { pose } : {}),
    ...(hands ? { hands } : {}),
    ...(face ? { face } : {}),
  };
}

/** Frame with valid shoulders and any presence of hands and face. */
export const bodyFrame: fc.Arbitrary<LandmarkFrame> = fc
  .tuple(aspectArb, validPose, optional(validHand), optional(validHand), optional(faceArb))
  .map(([a, p, l, r, f]) => build(a, p, l, r, f));

/** Frame with at least one valid hand and any presence of pose (possibly without shoulders) and face. */
export const handFrame: fc.Arbitrary<LandmarkFrame> = fc
  .tuple(
    aspectArb,
    optional(fc.array(landmark, { minLength: 0, maxLength: 33 })),
    optional(validHand),
    optional(validHand),
    optional(faceArb),
  )
  .filter(([, , l, r]) => l !== undefined || r !== undefined)
  .map(([a, p, l, r, f]) => build(a, p, l, r, f));

export type Vec = Point3;
export const vec: fc.Arbitrary<Vec> = fc.record({
  x: fc.double({ min: -5, max: 5, noNaN: true }),
  y: fc.double({ min: -5, max: 5, noNaN: true }),
  z: fc.double({ min: -5, max: 5, noNaN: true }),
});

function mapPoints<T extends Point3>(pts: readonly T[] | undefined, f: (p: T) => T): T[] | undefined {
  return pts?.map(f);
}

/** Applies a point transform to every landmark of a frame. */
export function mapFrame(frame: LandmarkFrame, f: (p: Landmark) => Landmark): LandmarkFrame {
  const pose = mapPoints(frame.pose, f);
  const left = mapPoints(frame.hands?.left, f);
  const right = mapPoints(frame.hands?.right, f);
  const face = mapPoints(frame.face, f);
  return {
    ...frame,
    ...(pose ? { pose } : {}),
    ...(left || right ? { hands: { ...(left ? { left } : {}), ...(right ? { right } : {}) } } : {}),
    ...(face ? { face } : {}),
  };
}

// ---- camera-mirror-fix: synthetic hands, convention arbitraries ----------------------------------------------------------------------------
// The raw frame is what the tracker sees (not mirrored). In it the learner's right hand is on the image's left (small x). These helpers build what
// the real tracker would see for a real hand, so a test never needs a camera.

/** A synthetic hand: 21 landmarks within 0.03 of (xRaw, yRaw), wrist (landmark 0) exactly on it, plus the MediaPipe label the real model gives. */
export interface SyntheticHand {
  readonly side: 'left' | 'right';
  readonly xRaw: number;
  readonly yRaw: number;
  /** The MediaPipe label of this real hand for the un-mirrored feed (see `realLabel`). */
  readonly label: 'Left' | 'Right';
  readonly score: number;
  readonly landmarks: { x: number; y: number; z: number }[];
}

export function syntheticHand(side: 'left' | 'right', xRaw: number, yRaw: number): SyntheticHand {
  // Landmark 9 (middle knuckle) sits 0.025 above the wrist so the hand passes MIN_WRIST_MCP_DISTANCE; the rest fan out within 0.03 of the wrist.
  const landmarks = Array.from({ length: 21 }, (_, i) => {
    if (i === 0) return { x: xRaw, y: yRaw, z: 0 };
    if (i === 9) return { x: xRaw, y: yRaw - 0.025, z: 0 };
    return { x: xRaw + ((i % 5) - 2) * 0.005, y: yRaw - 0.02 - (i % 4) * 0.002, z: 0 };
  });
  return { side, xRaw, yRaw, label: realLabel(side), score: 0.95, landmarks };
}

/** What `detectForVideo` returns for these hands, in the order given. */
export function handResultOfSynthetic(...hands: readonly SyntheticHand[]): { landmarks: { x: number; y: number; z: number }[][]; handedness: { categoryName: string; score: number }[][] } {
  return { landmarks: hands.map((h) => h.landmarks), handedness: hands.map((h) => [{ categoryName: h.label, score: h.score }]) };
}

/** Raw x values biased toward the places where bugs live: the edges 0, 1/3, 1/2, 2/3, 1 and the middle of each third. */
export const rawXArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1 / 3, 0.5, 2 / 3, 1, 1 / 6, 0.5, 5 / 6).chain((c) => fc.double({ min: -0.03, max: 0.03, noNaN: true }).map((d) => Math.min(1, Math.max(0, c + d)))),
);
/** Camera stream and preview box aspect ratios (width / height). */
export const streamAspectArb: fc.Arbitrary<number> = fc.double({ min: 0.5, max: 3, noNaN: true });
export const boxAspectArb: fc.Arbitrary<number> = fc.double({ min: 0.5, max: 3, noNaN: true });
/** A vertical zone range, as fractions of the frame height, at least 0.2 tall. */
export const zoneRangeArb: fc.Arbitrary<{ from: number; to: number }> = fc.double({ min: 0, max: 0.8, noNaN: true }).chain((from) => fc.double({ min: from + 0.2, max: 1, noNaN: true }).map((to) => ({ from, to })));
export const rodArb: fc.Arbitrary<0 | 1 | 2> = fc.constantFrom(0, 1, 2);
export const mirrorArb: fc.Arbitrary<boolean> = fc.boolean();

/**
 * The MediaPipe label the real model gives for the learner's own `side`, for the un-mirrored feed. It follows the one constant, so a retest that flips
 * HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT only needs the constant changed (camera-mirror-fix 3.5). Fixtures name the real hand with this, never a bare "Left" or "Right".
 */
export function realLabel(side: 'left' | 'right'): 'Left' | 'Right' {
  const own = side === 'left' ? 'Left' : 'Right';
  if (!HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT) return own;
  return own === 'Left' ? 'Right' : 'Left';
}

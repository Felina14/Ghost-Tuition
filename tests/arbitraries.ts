import fc from 'fast-check';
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

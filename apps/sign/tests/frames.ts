// Synthetic body frames for the tests (not a recording of any sign). The units are the Skeleton's body frame: the origin is the shoulder midpoint and
// the unit is the shoulder width, so the left shoulder is at x = +0.5 and the right at x = -0.5, and image y grows downward.
import fc from 'fast-check';
import type { HandFlags, HandsOf, NormalisedFrame, Point3 } from '../../../skeleton/index';

export const P = (x: number, y: number, z = 0): Point3 => ({ x, y, z });

/** Pose landmark indices used by the tests, written out here so a test does not depend on the App's own constants. */
export const IX = { nose: 0, mouthL: 9, mouthR: 10, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, hipL: 23, hipR: 24 } as const;

/** A standing, still body: head on top, arms hanging, hips 1.5 shoulder widths below the shoulders. */
export const REST: Readonly<Record<number, Point3>> = {
  [IX.nose]: P(0, -0.45),
  [IX.mouthL]: P(0.08, -0.3),
  [IX.mouthR]: P(-0.08, -0.3),
  [IX.shoulderL]: P(0.5, 0),
  [IX.shoulderR]: P(-0.5, 0),
  [IX.elbowL]: P(0.7, 0.75),
  [IX.elbowR]: P(-0.7, 0.75),
  [IX.wristL]: P(0.8, 1.55),
  [IX.wristR]: P(-0.8, 1.55),
  [IX.hipL]: P(0.4, 1.5),
  [IX.hipR]: P(-0.4, 1.5),
};

/** The zone anchors of a frame built from REST, worked out by hand from the design's starting values (forehead 0.2 above the nose, chin 0.12 below the mouth, chest 0.45 below the shoulders). */
export const REST_ANCHORS = { forehead: P(0, -0.65), chin: P(0, -0.18), chest: P(0, 0.45) } as const;

export interface BodyOpts {
  readonly t?: number;
  readonly confidence?: number;
  /** Pose landmarks to override, by index. */
  readonly at?: Readonly<Record<number, Point3>>;
  /** Visibility to override, by index (default 1). */
  readonly seen?: Readonly<Record<number, number>>;
  readonly hands?: HandsOf<Point3>;
  readonly face?: readonly Point3[];
  readonly handFlags?: HandFlags;
  /** Leave `poseVisibility` out, as a recording made before the field existed. */
  readonly noVisibility?: boolean;
}

/** A full 33-landmark body frame. */
export function bodyFrame(o: BodyOpts = {}): NormalisedFrame {
  const pose = Array.from({ length: 33 }, (_v, i) => o.at?.[i] ?? REST[i] ?? P(0, 0.2 + i * 0.01));
  const visibility = Array.from({ length: 33 }, (_v, i) => o.seen?.[i] ?? 1);
  return {
    mode: 'body',
    t: o.t ?? 0,
    confidence: o.confidence ?? 1,
    pose,
    ...(o.noVisibility ? {} : { poseVisibility: visibility }),
    ...(o.hands ? { hands: o.hands } : {}),
    ...(o.face ? { face: o.face } : {}),
    ...(o.handFlags ? { handFlags: o.handFlags } : {}),
  };
}

/** A frame with the right wrist at `wrist` (raised or not) and the left wrist hanging. */
export const withRight = (wrist: Point3, o: BodyOpts = {}): NormalisedFrame => bodyFrame({ ...o, at: { [IX.wristR]: wrist, ...o.at } });

/** Wrist positions that are clearly raised (well above the hip line at y = 1.5) and clearly lowered (at the hips). */
export const RAISED_R = P(-0.8, 0.9);
export const RAISED_L = P(0.8, 0.9);
export const LOWERED_R = REST[IX.wristR] as Point3;
export const LOWERED_L = REST[IX.wristL] as Point3;

// ---- Arbitraries ----

const coord = fc.double({ min: -3, max: 3, noNaN: true, noDefaultInfinity: true }).map((v) => (Object.is(v, -0) ? 0 : v));
export const point: fc.Arbitrary<Point3> = fc.record({ x: coord, y: coord, z: coord });
const flag = fc.constantFrom('held', 'overlap', 'duplicate-label' as const);
const vis = fc.double({ min: 0, max: 1, noNaN: true });

/** Any body frame: a pose of 0 to 33 points (a short list is allowed), optional visibility, hands, face and flags. */
export const anyBodyFrame: fc.Arbitrary<NormalisedFrame> = fc
  .record({
    pose: fc.array(point, { minLength: 0, maxLength: 33 }),
    visibility: fc.option(fc.array(vis, { minLength: 0, maxLength: 33 }), { nil: undefined }),
    left: fc.option(fc.array(point, { minLength: 1, maxLength: 21 }), { nil: undefined }),
    right: fc.option(fc.array(point, { minLength: 1, maxLength: 21 }), { nil: undefined }),
    face: fc.option(fc.array(point, { minLength: 1, maxLength: 12 }), { nil: undefined }),
    flagL: fc.option(flag, { nil: undefined }),
    flagR: fc.option(flag, { nil: undefined }),
    t: fc.nat(10000),
    confidence: vis,
  })
  .map((r): NormalisedFrame => {
    const hands = r.left || r.right ? { ...(r.left ? { left: r.left } : {}), ...(r.right ? { right: r.right } : {}) } : undefined;
    const flags = r.flagL || r.flagR ? { ...(r.flagL ? { left: r.flagL } : {}), ...(r.flagR ? { right: r.flagR } : {}) } : undefined;
    return {
      mode: 'body',
      t: r.t,
      confidence: r.confidence,
      pose: r.pose,
      ...(r.visibility ? { poseVisibility: r.visibility } : {}),
      ...(hands ? { hands } : {}),
      ...(r.face ? { face: r.face } : {}),
      ...(flags ? { handFlags: flags } : {}),
    };
  });

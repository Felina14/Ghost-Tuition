// Synthetic signs for the Checker's tests. NOT a claim about any ASL sign: a made-up "tap the chin" movement, so that the tests have a path, a place, a
// hand shape and a face to compare. The wrist rises to the chin zone, stays there for six of twelve frames, and goes back down.
import fc from 'fast-check';
import { mirrorFrame } from '../mirror';
import type { HandUse, SignFeatures, SignTarget, Take } from '../types';
import type { NormalisedFrame, Point3 } from '../../../skeleton/index';
import { bodyFrame, faceOf, IX, NOMINAL_HAND, P, REST_ANCHORS, withTipChanged } from './frames';

/** The wrist's path, twelve frames: up, six at the chin, down. The frames on the way are well away from every zone anchor. */
export const WAY: readonly Point3[] = [P(-0.8, 1.55), P(-0.6, 1.0), P(-0.45, 0.5), ...Array.from({ length: 6 }, () => REST_ANCHORS.chin), P(-0.45, 0.5), P(-0.6, 1.0), P(-0.8, 1.55)];
/** Frames 3 to 8 are the dwell at the chin. */
export const isDwell = (i: number): boolean => i >= 3 && i <= 8;

/** A small deterministic random source (so a test needs no Math.random): the same seed gives the same numbers. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SignOpts {
  /** Seed and size of the small random differences between two people signing the same thing. */
  readonly seed?: number;
  readonly jitter?: number;
  /** Added to the wrist and elbow in the dwell frames, and in the other frames. */
  readonly dwell?: Point3;
  readonly edge?: Point3;
  /** The right hand's landmarks. */
  readonly hand?: readonly Point3[];
  /** A face, or none. */
  readonly face?: readonly Point3[] | null;
  /** Raise the left hand too, mirroring the right (a two-handed sign). */
  readonly two?: boolean;
  /** Make the sign with the left hand: the mirror of the above. */
  readonly leftHanded?: boolean;
  readonly n?: number;
}

const add = (a: Point3, b: Point3): Point3 => P(a.x + b.x, a.y + b.y, a.z + b.z);

/** The frames of one performance of the synthetic sign. */
export function signFrames(o: SignOpts = {}): NormalisedFrame[] {
  const rand = rng(o.seed ?? 1);
  const j = o.jitter ?? 0;
  const noise = (): Point3 => P((rand() - 0.5) * 2 * j, (rand() - 0.5) * 2 * j, 0);
  const hand = o.hand ?? NOMINAL_HAND;
  const frames = Array.from({ length: o.n ?? WAY.length }, (_v, i): NormalisedFrame => {
    const k = Math.min(i, WAY.length - 1);
    const shift = isDwell(k) ? (o.dwell ?? P(0, 0, 0)) : (o.edge ?? P(0, 0, 0));
    const wrist = add(add(WAY[k] as Point3, shift), noise());
    const elbow = add(add(P(wrist.x - 0.25, wrist.y + 0.55), P(0, 0, 0)), noise());
    const at: Record<number, Point3> = { [IX.wristR]: wrist, [IX.elbowR]: elbow };
    if (o.two) {
      at[IX.wristL] = P(-wrist.x, wrist.y, wrist.z);
      at[IX.elbowL] = P(-elbow.x, elbow.y, elbow.z);
    }
    const jittered = hand.map((p) => add(p, P(noise().x * 0.5, noise().y * 0.5, 0)));
    const face = o.face === null ? undefined : (o.face ?? faceOf(8)).map((p) => add(p, noise()));
    return bodyFrame({ t: i * 50, at, hands: { right: jittered, ...(o.two ? { left: jittered } : {}) }, ...(face ? { face } : {}) });
  });
  return o.leftHanded ? frames.map((f) => mirror(f)) : frames;
}

// The App's own mirror is what makes a left-handed attempt, so the tests use it too (its own tests are in mirror.test.ts).
const mirror = (f: NormalisedFrame): NormalisedFrame => mirrorFrame(f);

export interface TargetOpts {
  readonly hands?: HandUse;
  readonly touches?: boolean;
  readonly features?: SignFeatures;
  /** How many takes (default 4). */
  readonly takes?: number;
  readonly jitter?: number;
  readonly face?: boolean;
}

export const CHIN_FEATURES: SignFeatures = { location: { zone: 'chin' } };

/** A sign target with synthetic takes made by "different people": the same movement with small differences. */
export function makeTarget(o: TargetOpts = {}): SignTarget {
  const hands = o.hands ?? 'one';
  const takes: Take[] = Array.from({ length: o.takes ?? 4 }, (_v, i) => ({
    id: `recordings/synthetic-take${i + 1}.json`,
    frames: signFrames({ seed: i + 1, jitter: o.jitter ?? 0.01, two: hands === 'two', ...(o.face ? {} : { face: null }) }),
  }));
  return { sign: 'synthetic', gloss: 'synthetic', status: 'pending-review', hands, touches: o.touches ?? false, features: o.features ?? CHIN_FEATURES, takes };
}

// ---- Arbitraries ----

const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });
const offset = fc.record({ x: range(-0.6, 0.6), y: range(-0.6, 0.6), z: fc.constant(0) });

/** An attempt that may be right, off in one place or another, left-handed, two-handed, with hands hidden or flagged, or low in visibility. */
export const attemptArb: fc.Arbitrary<NormalisedFrame[]> = fc
  .record({
    seed: fc.nat(100000),
    jitter: range(0, 0.05),
    dwell: offset,
    edge: offset,
    left: fc.boolean(),
    two: fc.boolean(),
    n: fc.integer({ min: 6, max: 16 }),
    hide: fc.constantFrom('none', 'hands', 'face', 'nose', 'elbow', 'wrist', 'all'),
    flag: fc.constantFrom(undefined, 'held', 'overlap', 'duplicate-label'),
    flagEvery: fc.integer({ min: 1, max: 4 }),
  })
  .map((r) => {
    const frames = signFrames({ seed: r.seed, jitter: r.jitter, dwell: r.dwell, edge: r.edge, two: r.two, leftHanded: r.left, n: r.n });
    return frames.map((f, i): NormalisedFrame => {
      if (f.mode !== 'body') return f;
      const vis = [...(f.poseVisibility ?? [])];
      const zero = (ix: readonly number[]): void => ix.forEach((k) => (vis[k] = 0));
      if (r.hide === 'nose') zero([0]);
      if (r.hide === 'elbow') zero([IX.elbowL, IX.elbowR]);
      if (r.hide === 'wrist') zero([IX.wristL, IX.wristR]);
      if (r.hide === 'all') zero(vis.map((_v, k) => k));
      const { hands, face, handFlags: _flags, ...rest } = f;
      return {
        ...rest,
        poseVisibility: vis,
        ...(r.hide === 'hands' || !hands ? {} : { hands }),
        ...(r.hide === 'face' || !face ? {} : { face }),
        ...(r.flag && i % r.flagEvery === 0 ? { handFlags: { right: r.flag, left: r.flag } } : {}),
      };
    });
  });

export { withTipChanged };

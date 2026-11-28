import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HandFlag, NormalisedFrame, Point3 } from '../../../skeleton/index';
import { MIN_FEATURE_VISIBLE_FRAMES } from '../../../skeleton/index';
import { createSignChecker, type JudgeEvent } from '../checker';
import { featureSpecs } from '../features';
import type { SignFeatures } from '../types';
import { IX, NOMINAL_HAND, P, point, withTipChanged } from './frames';
import { CHIN_FEATURES, makeTarget, signFrames } from './signs';

const FLAGS = ['held', 'overlap', 'duplicate-label'] as const;
const flag = fc.constantFrom<HandFlag>(...FLAGS);
const hand = fc.array(point, { minLength: 21, maxLength: 21 });
const FEATURES: SignFeatures = { location: { zone: 'chin' }, face: { indices: [1, 3], say: 'eyebrows up' } };
const target = makeTarget({ features: FEATURES, face: true });

/** Runs a Checker with a spy and returns the result and what each judge saw. */
function run(frames: readonly NormalisedFrame[], t = target) {
  const events: JudgeEvent[] = [];
  const result = createSignChecker((e) => events.push(e)).check(frames, t);
  return { result, events };
}
const body = (f: NormalisedFrame): Extract<NormalisedFrame, { mode: 'body' }> => f as Extract<NormalisedFrame, { mode: 'body' }>;

/** The frames at `idx` flagged on the right hand, with the hand's landmarks replaced by `junk` (one list per flagged frame). */
function flagFrames(frames: readonly NormalisedFrame[], idx: ReadonlySet<number>, flags: readonly HandFlag[], junk: readonly (readonly Point3[])[]): NormalisedFrame[] {
  let k = 0;
  return frames.map((f, i) => {
    if (!idx.has(i)) return f;
    const n = k++;
    return { ...body(f), hands: { right: junk[n % junk.length] as Point3[] }, handFlags: { right: flags[n % flags.length] as HandFlag } };
  });
}

// The tracker marks the frames just after an overlap as flagged as well (HAND_OVERLAP_SETTLE_MS), so the Checker treats every flagged frame alike: this is
// the only kind of "not clearly visible" frame it ever receives, and these properties cover it.
describe('P10: occluded frames never decide the handshape (Req 6.1, 6.3)', () => {
  const subset = fc.uniqueArray(fc.integer({ min: 0, max: 11 }), { minLength: 1, maxLength: 12 });

  it('P10: replacing the hand landmarks of flagged frames with other values never changes the result', () => {
    fc.assert(
      fc.property(fc.nat(10000), subset, fc.array(flag, { minLength: 1, maxLength: 4 }), fc.array(hand, { minLength: 1, maxLength: 3 }), fc.array(hand, { minLength: 1, maxLength: 3 }), (seed, idx, flags, junkA, junkB) => {
        const base = signFrames({ seed, jitter: 0.01 });
        const a = flagFrames(base, new Set(idx), flags, junkA);
        const b = flagFrames(base, new Set(idx), flags, junkB);
        expect(run(a).result).toEqual(run(b).result);
      }),
    );
  });

  it('P10: the handshape judge is handed no flagged frame, and no frame without its hand', () => {
    fc.assert(
      fc.property(fc.nat(10000), subset, fc.array(flag, { minLength: 1, maxLength: 4 }), fc.array(hand, { minLength: 1, maxLength: 3 }), (seed, idx, flags, junk) => {
        const frames = flagFrames(signFrames({ seed, jitter: 0.01 }), new Set(idx), flags, junk);
        const { events } = run(frames);
        for (const e of events.filter((x) => x.feature === 'handshape')) {
          expect(e.visible.every((f) => f.handFlags?.right === undefined && !!f.hands?.right)).toBe(true);
          expect(e.visible.length).toBeLessThanOrEqual(12 - idx.length);
        }
      }),
    );
  });

  it('P10: a flagged left hand, which a one-handed sign does not use, changes nothing at all', () => {
    fc.assert(
      fc.property(fc.nat(10000), fc.array(flag, { minLength: 1, maxLength: 4 }), hand, (seed, flags, junk) => {
        const base = signFrames({ seed, jitter: 0.01 });
        const noisy = base.map((f, i) => ({ ...body(f), hands: { ...body(f).hands, left: junk }, handFlags: { left: flags[i % flags.length] as HandFlag } }) as NormalisedFrame);
        expect(run(noisy).result).toEqual(run(base).result);
      }),
    );
  });

  it('P10: with every frame flagged the handshape is never seen: uncertain, naming the hand, whatever else is wrong', () => {
    fc.assert(
      fc.property(fc.nat(10000), flag, hand, (seed, f, junk) => {
        const frames = flagFrames(signFrames({ seed, jitter: 0.01, dwell: P(0, 0.7), edge: P(1.4, 0) }), new Set(Array.from({ length: 12 }, (_v, i) => i)), [f], [junk]);
        expect(run(frames).result).toEqual({ status: 'uncertain', unseen: [{ feature: 'handshape', bodyPart: 'right hand' }] });
      }),
    );
  });
});

describe('P11: pose-derived features ignore hand flags and hand landmarks (Req 6.2)', () => {
  const POSE_FEATURES = ['hand', 'location', 'movement'];
  const pose = (events: readonly JudgeEvent[]) => events.filter((e) => POSE_FEATURES.includes(e.feature)).map((e) => ({ feature: e.feature, verdict: e.verdict, n: e.visible.length }));
  const wrongness = fc.record({ dwell: fc.record({ x: fc.double({ min: -0.5, max: 0.5, noNaN: true }), y: fc.double({ min: -0.5, max: 0.9, noNaN: true }), z: fc.constant(0) }), edge: fc.record({ x: fc.double({ min: -1.5, max: 1.5, noNaN: true }), y: fc.constant(0), z: fc.constant(0) }) });

  it('P11: flags and landmarks of the hand the sign does not use change none of the three verdicts, nor the result', () => {
    fc.assert(
      fc.property(fc.nat(10000), wrongness, fc.array(flag, { minLength: 1, maxLength: 4 }), hand, (seed, w, flags, junk) => {
        const base = signFrames({ seed, jitter: 0.01, dwell: w.dwell, edge: w.edge });
        const noisy = base.map((f, i) => ({ ...body(f), hands: { ...body(f).hands, left: junk }, handFlags: { left: flags[i % flags.length] as HandFlag, right: undefined } }) as NormalisedFrame);
        const a = run(base);
        const b = run(noisy);
        expect(pose(b.events)).toEqual(pose(a.events));
        expect(b.result).toEqual(a.result);
      }),
    );
  });

  it('P11: any other values for the signing hand\'s own landmarks (still clearly visible) change none of the three verdicts', () => {
    fc.assert(
      fc.property(fc.nat(10000), wrongness, fc.array(hand, { minLength: 12, maxLength: 12 }), (seed, w, junk) => {
        const base = signFrames({ seed, jitter: 0.01, dwell: w.dwell, edge: w.edge });
        const other = base.map((f, i) => ({ ...body(f), hands: { right: junk[i] as Point3[] } }) as NormalisedFrame);
        // Other hand landmarks can make the handshape the first mismatch, and judging stops there (it comes before the movement in the priority order), so
        // the movement may not be judged at all; every pose feature that is judged gets exactly the verdict it gets with the real hand.
        const before = pose(run(base).events);
        for (const e of pose(run(other).events)) expect(e).toEqual(before.find((x) => x.feature === e.feature));
      }),
    );
  });
});

describe('P12: a feature that was never seen is named, and it comes first (Req 6.4, 6.5)', () => {
  const frames = (k: number, hideFor: (f: Extract<NormalisedFrame, { mode: 'body' }>) => NormalisedFrame): NormalisedFrame[] => {
    // Wrong in every way: the hand dwells in the neutral zone, the path is off, a finger is moved, the face is shifted.
    const wrongHand = withTipChanged(NOMINAL_HAND, 12, 0.9);
    const all = signFrames({ seed: 7, jitter: 0.01, dwell: P(0.9, 0.2), edge: P(1.4, 0), hand: wrongHand, face: Array.from({ length: 8 }, (_v, i) => P(0.5 + 0.01 * i, 0.5 + 0.02 * i, 0)) });
    return all.map((f, i) => (i < k ? f : hideFor(body(f))));
  };
  const hiders: Record<string, (f: Extract<NormalisedFrame, { mode: 'body' }>) => NormalisedFrame> = {
    location: (f) => ({ ...f, poseVisibility: (f.poseVisibility ?? []).map((v, i) => (i === IX.nose ? 0 : v)) }),
    handshape: (f) => ({ ...f, hands: undefined }) as NormalisedFrame,
    movement: (f) => ({ ...f, poseVisibility: (f.poseVisibility ?? []).map((v, i) => (i === IX.elbowR ? 0 : v)) }),
    face: (f) => ({ ...f, face: undefined }) as NormalisedFrame,
  };
  const spec = (name: string) => featureSpecs(target, 'right').find((s) => s.name === name) as { name: string; bodyPart: string };

  it('P12: the attempt is wrong everywhere when everything is seen (so the property below is not vacuous)', () => {
    const r = run(frames(12, (f) => f)).result;
    expect(r.status).toBe('mistake');
  });

  it('P12: seen in fewer than MIN_FEATURE_VISIBLE_FRAMES frames gives uncertain naming that feature and its body part, even though every other feature is wrong', () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(hiders)), fc.integer({ min: 0, max: MIN_FEATURE_VISIBLE_FRAMES - 1 }), (which, k) => {
        const r = run(frames(k, hiders[which] as (f: Extract<NormalisedFrame, { mode: 'body' }>) => NormalisedFrame)).result;
        expect(r.status, which).toBe('uncertain');
        const want = spec(which);
        expect(r.status === 'uncertain' && r.unseen?.some((u) => u.feature === want.name && u.bodyPart === want.bodyPart), which).toBe(true);
      }),
    );
  });

  it('P12: seen in exactly MIN_FEATURE_VISIBLE_FRAMES frames is enough to be judged', () => {
    for (const which of Object.keys(hiders)) {
      const r = run(frames(MIN_FEATURE_VISIBLE_FRAMES, hiders[which] as (f: Extract<NormalisedFrame, { mode: 'body' }>) => NormalisedFrame)).result;
      expect(r.status === 'uncertain' && r.unseen?.some((u) => u.feature === spec(which).name), which).not.toBe(true);
    }
  });

  it('P12: the hand that signs, never seen, is named "hand" with its side', () => {
    const r = run(signFrames({ seed: 7 }).map((f) => ({ ...body(f), poseVisibility: (body(f).poseVisibility ?? []).map((v, i) => (i === IX.wristR ? 0 : v)) }) as NormalisedFrame)).result;
    expect(r.status).toBe('uncertain');
    expect(r.status === 'uncertain' && r.unseen?.some((u) => u.feature === 'hand' && u.bodyPart === 'right hand')).toBe(true);
  });

  it('a mistake about the number of hands, which was seen, is not hidden by a feature that was not (it is certain and first)', () => {
    const two = signFrames({ seed: 7, two: true }).map((f) => ({ ...body(f), face: undefined }) as NormalisedFrame);
    expect(run(two).result).toMatchObject({ status: 'mistake', mistake: { code: 'sign.hand' } });
  });
});

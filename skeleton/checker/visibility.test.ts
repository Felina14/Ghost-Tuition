import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bodyFrame, flagsOf, withHandFlags, withPoseVisibility, type TestHandFlag } from '../../tests/fixtures/handTestSupport';
import { MIN_FEATURE_VISIBLE_FRAMES } from '../constants';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { PartSpec } from './landmarks';
import { comparePose } from './pose';
import { compareSequence } from './sequence';

// hand-overlap-tracking, tasks 5.2 and 5.3: the static-pose helper and the sequence helper judge only what was really seen.
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const pose = (dx = 0): Point3[] => range(33).map((i) => ({ x: i / 10 + dx, y: (i % 5) / 10, z: 0 }));
const hand = (dx = 0, dz = 0): Point3[] => range(21).map((i) => ({ x: i / 20 + dx, y: 0.5, z: dz }));
const vis = (v = 0.9, overrides: Record<number, number> = {}): number[] => range(33).map((i) => overrides[i] ?? v);
const flag = fc.constantFrom<TestHandFlag>('held', 'overlap', 'duplicate-label');

const head: PartSpec = { name: 'head', source: 'pose', indices: [0, 1, 2], tolerance: 0.3 };
const rightHand: PartSpec = { name: 'right hand', source: 'rightHand', indices: [0, 4, 8, 12, 16, 20] };

function frame(opts: { t?: number; dx?: number; right?: Point3[]; flag?: TestHandFlag; visibility?: number[] } = {}): NormalisedFrame {
  const f = bodyFrame(opts.t ?? 0, pose(opts.dx ?? 0), { right: opts.right ?? hand(opts.dx ?? 0) });
  return withHandFlags(withPoseVisibility(f, opts.visibility ?? vis()), opts.flag ? { right: opts.flag } : undefined);
}

describe('comparePose and visibility', () => {
  const target = frame();

  it('a hand part of a flagged hand is uncertain, for each flag, even when the landmarks equal the target', () => {
    for (const f of ['held', 'overlap', 'duplicate-label'] as const) {
      const r = comparePose(frame({ flag: f }), target, { parts: [rightHand] });
      expect(r.status, f).toBe('uncertain');
      expect(r.parts[0]).toMatchObject({ part: 'right hand', distance: null, verdict: 'uncertain' });
    }
  });

  it('the other parts are judged as before: a pose mismatch still wins, a pose match stays a match', () => {
    const farHead = frame({ flag: 'overlap', dx: 2, right: hand() });
    expect(comparePose(farHead, target, { parts: [head, rightHand] }).status).toBe('mismatch');
    const r = comparePose(frame({ flag: 'overlap' }), target, { parts: [head, rightHand] });
    expect(r.parts.map((p) => p.verdict)).toEqual(['match', 'uncertain']);
    expect(r.status).toBe('uncertain');
  });

  it('a pose part with a landmark below CONFIDENCE_THRESHOLD is uncertain', () => {
    const f = frame({ visibility: vis(0.9, { 1: 0.2 }) });
    expect(comparePose(f, target, { parts: [head] }).parts[0]?.verdict).toBe('uncertain');
    expect(comparePose(frame({ visibility: vis(0.9, { 5: 0.2 }) }), target, { parts: [head] }).parts[0]?.verdict).toBe('match'); // an unused landmark
  });

  it('the target frame (a recording) is not checked for flags, and a frame without poseVisibility counts as visible', () => {
    const legacy = bodyFrame(0, pose(), { right: hand() });
    expect(comparePose(legacy, withHandFlags(target, { right: 'held' }), { parts: [head, rightHand] }).status).toBe('match');
  });

  it('property: the garbage landmarks of a flagged hand never change the result', () => {
    const garbage = fc.array(fc.record({ x: fc.double({ min: -3, max: 3, noNaN: true }), y: fc.double({ min: -3, max: 3, noNaN: true }), z: fc.double({ min: -3, max: 3, noNaN: true }) }), { minLength: 21, maxLength: 21 });
    fc.assert(
      fc.property(flag, garbage, garbage, fc.double({ min: 0, max: 1.5, noNaN: true }), (kind, g1, g2, dx) => {
        const a = comparePose(frame({ flag: kind, right: g1, dx }), target, { parts: [head, rightHand] });
        const b = comparePose(frame({ flag: kind, right: g2, dx }), target, { parts: [head, rightHand] });
        expect(a).toEqual(b);
      }),
    );
  });
});

describe('compareSequence and visibility', () => {
  const parts: PartSpec[] = [head, rightHand];
  const wave = (n: number, d: number, extra: (i: number) => Parameters<typeof frame>[0] = () => ({})): NormalisedFrame[] =>
    range(n).map((i) => frame({ t: i * 50, dx: (d * (1 + Math.sin(i / 3))) / 10, ...extra(i) }));
  const target = wave(16, 0.2);

  it('with everything visible the result is the plain one', () => {
    const r = compareSequence(wave(16, 0.2), target, { parts });
    expect(r.status).toBe('match');
    expect(r.unseen).toBeUndefined();
  });

  it('a part visible in MIN_FEATURE_VISIBLE_FRAMES learner frames is judged, in one fewer it is unseen and named', () => {
    const flaggedExcept = (visible: number) => wave(16, 0.2, (i) => (i < visible ? {} : { flag: 'overlap' as const }));
    expect(compareSequence(flaggedExcept(MIN_FEATURE_VISIBLE_FRAMES), target, { parts }).reason).not.toBe('unseen');
    const r = compareSequence(flaggedExcept(MIN_FEATURE_VISIBLE_FRAMES - 1), target, { parts });
    expect(r).toMatchObject({ status: 'uncertain', distance: null, reason: 'unseen', unseen: [{ feature: 'right hand', bodyPart: 'right hand' }] });
  });

  it('an unseen part is uncertain even when the timing would be a mismatch (the uncertain result comes first)', () => {
    const r = compareSequence(wave(8, 0.2, () => ({ flag: 'held' as const })), wave(30, 0.2), { parts });
    expect(r.reason).toBe('unseen');
  });

  it('hand frames that are flagged do not decide the movement: pose parts keep driving the alignment', () => {
    // The hand part is unflagged in most frames; in the flagged frames only the pose part counts.
    const flaggedSome = wave(16, 0.2, (i) => (i % 4 === 3 ? { flag: 'overlap' as const, right: hand(9, 9) } : {}));
    expect(compareSequence(flaggedSome, target, { parts }).status).toBe('match');
  });

  it('a learner frame in which no part was seen is left out, exactly as if it were not there', () => {
    const hidden = (i: number) => (i === 5 || i === 9 ? { flag: 'overlap' as const, right: hand(7, 7), visibility: vis(0.1) } : {});
    const withHidden = wave(17, 0.9, (i) => hidden(i));
    const without = withHidden.filter((_f, i) => i !== 5 && i !== 9);
    const a = compareSequence(withHidden, target, { parts, matchThreshold: 0.01 });
    const b = compareSequence(without, target, { parts, matchThreshold: 0.01 });
    expect(a.distance).not.toBeNull();
    expect(a.distance).toBe(b.distance);
    expect(a.status).toBe(b.status);
    expect(a.contributions).toEqual(b.contributions);
  });

  it('property: replacing the landmarks of frames in which a part was not seen never changes the result', () => {
    const garbage = fc.array(fc.record({ x: fc.double({ min: -3, max: 3, noNaN: true }), y: fc.double({ min: -3, max: 3, noNaN: true }), z: fc.double({ min: -3, max: 3, noNaN: true }) }), { minLength: 21, maxLength: 21 });
    fc.assert(
      fc.property(fc.array(fc.option(flag, { nil: undefined, freq: 3 }), { minLength: 16, maxLength: 16 }), garbage, garbage, fc.double({ min: 0, max: 3, noNaN: true }), (flags, g1, g2, d) => {
        const build = (g: Point3[]) => wave(16, d, (i) => (flags[i] ? { flag: flags[i] as TestHandFlag, right: g } : {}));
        const a = compareSequence(build(g1), target, { parts, matchThreshold: 0.01 });
        const b = compareSequence(build(g2), target, { parts, matchThreshold: 0.01 });
        expect(a).toEqual(b);
        // And the flags really were what hid the hand: flagged frames are exactly the unseen ones.
        const visibleCount = flags.filter((f) => f === undefined).length;
        if (visibleCount < MIN_FEATURE_VISIBLE_FRAMES) expect(a.reason).toBe('unseen');
        expect(build(g1).map((f) => flagsOf(f)?.right !== undefined)).toEqual(flags.map((f) => f !== undefined));
      }),
    );
  });
});

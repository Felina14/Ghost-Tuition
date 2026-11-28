import { describe, expect, it } from 'vitest';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { PartSpec } from './landmarks';
import { comparePose } from './pose';
import { compareSequence } from './sequence';

// hand-overlap-tracking, task 2.5: golden values for the static-pose helper and the sequence helper on fully visible,
// flag-free frames. They were recorded from the code BEFORE the fix. The fix makes both helpers visibility-aware (design.md,
// "Feature helpers") and must not change any of these numbers (requirement 3.10). These tests pass before and after the fix.

const pts = (n: number, f: (i: number) => Point3): Point3[] => Array.from({ length: n }, (_, i) => f(i));
const body = (t: number, dx: number, dy: number): NormalisedFrame => ({
  mode: 'body',
  t,
  confidence: 0.9,
  pose: pts(33, (i) => ({ x: i / 10 + dx, y: (i % 5) / 10 + dy, z: 0 })),
  hands: {
    left: pts(21, (i) => ({ x: i / 20 + dx, y: 0.5 + dy, z: 0.1 })),
    right: pts(21, (i) => ({ x: -i / 20 + dx, y: 0.5 - dy, z: -0.1 })),
  },
});
const head: PartSpec = { name: 'head', source: 'pose', indices: [0, 1, 2], tolerance: 0.3 };
const leftHand: PartSpec = { name: 'left hand', source: 'leftHand', indices: [0, 4, 8, 12, 16, 20] };
const rightHand: PartSpec = { name: 'right hand', source: 'rightHand', indices: [0, 4, 8] };
const seq = (n: number, d: number): NormalisedFrame[] => Array.from({ length: n }, (_, k) => body(k * 50, (d * (1 + Math.sin(k / 3))) / 10, (d * Math.cos(k / 4)) / 10));

describe('golden values: comparePose on fully visible frames (recorded before the fix)', () => {
  it('match: every part within tolerance', () => {
    const r = comparePose(body(0, 0.05, 0), body(0, 0, 0), { parts: [head, leftHand, rightHand] });
    expect(r.status).toBe('match');
    expect(r.parts.map((p) => [p.part, p.verdict])).toEqual([['head', 'match'], ['left hand', 'match'], ['right hand', 'match']]);
    for (const p of r.parts) expect(p.distance).toBeCloseTo(0.05, 12);
    expect(r.mismatches).toEqual([]);
  });

  it('uncertain: distance between tolerance and tolerance + UNCERTAIN_MARGIN', () => {
    const r = comparePose(body(0, 0.35, 0), body(0, 0, 0), { parts: [head] });
    expect(r.status).toBe('uncertain');
    expect(r.parts[0]?.verdict).toBe('uncertain');
    expect(r.parts[0]?.distance).toBeCloseTo(0.35, 12);
  });

  it('mismatch: every part far away, with the centroids named', () => {
    const r = comparePose(body(0, 0.8, 0.2), body(0, 0, 0), { parts: [head, leftHand, rightHand] });
    expect(r.status).toBe('mismatch');
    for (const p of r.parts) {
      expect(p.verdict).toBe('mismatch');
      expect(p.distance).toBeCloseTo(0.8246211251235321, 12);
    }
    expect(r.mismatches.map((m) => [m.part, m.expected, m.actual])).toEqual([
      ['head', '(0.10, 0.10, 0.00)', '(0.90, 0.30, 0.00)'],
      ['left hand', '(0.50, 0.50, 0.10)', '(1.30, 0.70, 0.10)'],
      ['right hand', '(-0.20, 0.50, -0.10)', '(0.60, 0.30, -0.10)'],
    ]);
  });
});

describe('golden values: compareSequence on fully visible frames (recorded before the fix)', () => {
  const parts = [head, leftHand];

  it('match', () => {
    const r = compareSequence(seq(12, 0.2), seq(14, 0.2), { parts });
    expect(r.status).toBe('match');
    expect(r.distance).toBeCloseTo(0.000536333604996968, 12);
    expect(r.contributions).toEqual([]);
  });

  it('mismatch with per-part contributions that sum to the distance', () => {
    const r = compareSequence(seq(12, 6), seq(14, 0.2), { parts });
    expect(r.status).toBe('mismatch');
    expect(r.distance).toBeCloseTo(0.834264754374813, 12);
    expect(r.contributions.map((c) => c.part)).toEqual(['head', 'left hand']);
    expect(r.contributions[0]?.contribution).toBeCloseTo(0.278088251458271, 12);
    expect(r.contributions[1]?.contribution).toBeCloseTo(0.556176502916542, 12);
  });

  it('timing: a frame-count ratio outside 0.5 to 2 is a mismatch without a distance', () => {
    const r = compareSequence(seq(8, 0.2), seq(30, 0.2), { parts });
    expect(r).toEqual({ status: 'mismatch', distance: null, reason: 'timing', contributions: [] });
  });

  it('too short and a target with missing landmarks stay uncertain', () => {
    expect(compareSequence(seq(3, 0.2), seq(14, 0.2), { parts }).reason).toBe('too-short');
    const noHands = (frames: NormalisedFrame[]): NormalisedFrame[] => frames.map((f) => (f.mode === 'body' ? { mode: 'body' as const, t: f.t, confidence: f.confidence, pose: f.pose } : f));
    expect(compareSequence(seq(12, 0.2), noHands(seq(14, 0.2)), { parts }).reason).toBe('missing-landmarks');
  });

  // Changed on purpose by hand-overlap-tracking task 5.3 (design.md, "Feature helpers"): a learner whose frames lack a part is no longer a
  // blanket `missing-landmarks`; the part counts as not seen, and the result is `uncertain` with reason `unseen` naming it. Before the fix
  // this was `missing-landmarks`. Every case where all parts are present and visible is unchanged.
  it('a learner with no hands at all is uncertain and the part is named as not seen', () => {
    const noHands = seq(12, 0.2).map((f) => (f.mode === 'body' ? { mode: 'body' as const, t: f.t, confidence: f.confidence, pose: f.pose } : f));
    const r = compareSequence(noHands, seq(14, 0.2), { parts });
    expect(r).toMatchObject({ status: 'uncertain', distance: null, reason: 'unseen', unseen: [{ feature: 'left hand', bodyPart: 'left hand' }] });
  });
});

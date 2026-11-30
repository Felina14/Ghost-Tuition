import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HAND_ASSIGN_MARGIN, HAND_CONTINUITY_MAX_AGE_MS, HAND_CONTINUITY_MAX_DX, HAND_LABEL_MIN_SCORE, HAND_OVERLAP_IOU, HAND_POSE_WRIST_MAX_DIST } from '../constants';
import { handPoints } from '../../tests/fixtures/handTestSupport';
import type { Point3 } from '../types/frame';
import { boxIou, resolveHands, type DetectedHand, type HandResolveContext } from './hands';

// hand-overlap-tracking, task 4.1: label resolution tiers, boundaries and invariants. Aspect is 1 here so image units equal distance units.
const CTX: HandResolveContext = { aspect: 1, t: 1000 };
const det = (label: 'Left' | 'Right', score: number, x: number, y = 0.5): DetectedHand => ({ label, score, landmarks: handPoints(x, y) });
/** A hand whose landmarks fill the rectangle [x, x + w] by [y, y + w] (corners included). Landmark 0 is the top-left corner. */
const rect = (label: 'Left' | 'Right', x: number, w: number, y = 0.2): DetectedHand => ({
  label,
  score: 0.95,
  landmarks: Array.from({ length: 21 }, (_, i): Point3 => ({ x: x + (i % 2 === 0 ? 0 : w), y: y + (i % 4 < 2 ? 0 : w), z: 0 })),
});

describe('resolveHands tier 1: pose wrists', () => {
  const wrists = { left: { x: 0.7, y: 0.5 }, right: { x: 0.3, y: 0.5 } };

  it('uses the nearest pose wrist and ignores the label and the score', () => {
    const r = resolveHands([det('Left', 0.1, 0.7), det('Left', 0.1, 0.3)], { ...CTX, poseWrists: wrists });
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.7, 9);
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.3, 9);
    expect(r.flags).toEqual({ left: 'duplicate-label', right: 'duplicate-label' });
  });

  it('matches a hand at HAND_POSE_WRIST_MAX_DIST - 0.01 by pose, and not at + 0.01 (then the label decides)', () => {
    const only = { right: { x: 0.3, y: 0.5 } };
    // The label says the learner's left hand ("Left"; camera-mirror-fix 3.3 removed the swap), the pose wrist says right.
    const near = resolveHands([det('Left', 0.95, 0.3 + HAND_POSE_WRIST_MAX_DIST - 0.01)], { ...CTX, poseWrists: only });
    expect(near.hands.right).toBeDefined();
    expect(near.hands.left).toBeUndefined();
    const far = resolveHands([det('Left', 0.95, 0.3 + HAND_POSE_WRIST_MAX_DIST + 0.01)], { ...CTX, poseWrists: only });
    expect(far.hands.left).toBeDefined();
    expect(far.hands.right).toBeUndefined();
  });

  it('flags both hands as overlapping when another assignment is within HAND_ASSIGN_MARGIN, and not otherwise', () => {
    const d = 0.05;
    const w = { left: { x: 0.5 + d, y: 0.5 }, right: { x: 0.5 - d, y: 0.5 } };
    // One hand between the wrists: the two assignments differ by 2e.
    const close = resolveHands([det('Left', 0.9, 0.5 + (HAND_ASSIGN_MARGIN / 2) * 0.9)], { ...CTX, poseWrists: w });
    expect(close.overlap).toBe(true);
    expect(Object.values(close.flags)).toEqual(['overlap']);
    const clear = resolveHands([det('Left', 0.9, 0.5 + HAND_ASSIGN_MARGIN)], { ...CTX, poseWrists: w });
    expect(clear.overlap).toBe(false);
    expect(clear.flags).toEqual({});
    expect(clear.hands.left).toBeDefined(); // still the nearest wrist
  });

  it('uses the aspect: a horizontal gap counts as image width times aspect', () => {
    const w = { right: { x: 0.3, y: 0.5 } };
    // 0.1 apart in x: 0.1 at aspect 1 (inside), 0.16 at aspect 1.6 (outside).
    expect(resolveHands([det('Left', 0.95, 0.4)], { aspect: 1, t: 0, poseWrists: w }).hands.right).toBeDefined();
    expect(resolveHands([det('Left', 0.95, 0.4)], { aspect: 1.6, t: 0, poseWrists: w }).hands.right).toBeUndefined();
  });
});

describe('resolveHands tier 2: the previous frame', () => {
  const previous = { left: { wrist: { x: 0.3, y: 0.5 }, t: 900 }, right: { wrist: { x: 0.7, y: 0.5 }, t: 900 } };

  it('places each hand next to its own last position, whatever the label and the horizontal order say', () => {
    // Previous: left hand at 0.3 (a learner with crossed arms). Both labels equal.
    const r = resolveHands([det('Left', 0.9, 0.32), det('Left', 0.9, 0.68)], { ...CTX, previous });
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.32, 9);
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.68, 9);
  });

  it('ignores a previous position that is HAND_CONTINUITY_MAX_AGE_MS old or older', () => {
    const old = { left: { wrist: { x: 0.3, y: 0.5 }, t: CTX.t - HAND_CONTINUITY_MAX_AGE_MS }, right: { wrist: { x: 0.7, y: 0.5 }, t: CTX.t - HAND_CONTINUITY_MAX_AGE_MS } };
    const stale = resolveHands([det('Left', 0.9, 0.32), det('Left', 0.9, 0.68)], { ...CTX, previous: old });
    expect(stale.hands.left?.[0]?.x).toBeCloseTo(0.68, 9); // horizontal order: larger x is left
    const young = { left: { ...old.left, t: CTX.t - HAND_CONTINUITY_MAX_AGE_MS + 1 }, right: { ...old.right, t: CTX.t - HAND_CONTINUITY_MAX_AGE_MS + 1 } };
    expect(resolveHands([det('Left', 0.9, 0.32), det('Left', 0.9, 0.68)], { ...CTX, previous: young }).hands.left?.[0]?.x).toBeCloseTo(0.32, 9);
  });

  it('ignores a previous position more than HAND_CONTINUITY_MAX_DX away horizontally', () => {
    const one = { left: { wrist: { x: 0.3, y: 0.5 }, t: 900 } };
    const near = resolveHands([det('Right', 0.9, 0.3 + HAND_CONTINUITY_MAX_DX - 0.01)], { ...CTX, previous: one });
    expect(near.hands.left).toBeDefined(); // by continuity, although the label says the learner's right hand
    const far = resolveHands([det('Right', 0.9, 0.3 + HAND_CONTINUITY_MAX_DX + 0.01)], { ...CTX, previous: one });
    expect(far.hands.right).toBeDefined(); // by label
    expect(far.hands.left).toBeUndefined();
  });

  it('is only used for hands the pose did not place', () => {
    const r = resolveHands([det('Left', 0.9, 0.7), det('Right', 0.9, 0.3)], { ...CTX, poseWrists: { left: { x: 0.7, y: 0.5 } }, previous });
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.7, 9);
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.3, 9);
  });
});

describe('resolveHands tier 3: horizontal order and the label', () => {
  it('puts the larger wrist x on the anatomical left, whatever the labels and scores', () => {
    for (const labels of [['Left', 'Left'], ['Right', 'Right'], ['Left', 'Right'], ['Right', 'Left']] as const) {
      const r = resolveHands([det(labels[0], 0.2, 0.2), det(labels[1], 0.2, 0.6)], CTX);
      expect(r.hands.left?.[0]?.x).toBeCloseTo(0.6, 9);
      expect(r.hands.right?.[0]?.x).toBeCloseTo(0.2, 9);
    }
  });

  it('with identical wrists the first hand keeps the side of its own label', () => {
    const r = resolveHands([det('Right', 0.95, 0.4), det('Right', 0.95, 0.4)], CTX);
    expect(r.hands.left).toBeDefined();
    expect(r.hands.right).toBeDefined();
  });

  it('a single hand follows its own label (no swap; camera-mirror-fix 3.3) when its score is at least HAND_LABEL_MIN_SCORE, and is omitted below', () => {
    expect(resolveHands([det('Right', HAND_LABEL_MIN_SCORE, 0.4)], CTX).hands.right).toBeDefined();
    expect(resolveHands([det('Left', HAND_LABEL_MIN_SCORE, 0.4)], CTX).hands.left).toBeDefined();
    expect(resolveHands([det('Left', HAND_LABEL_MIN_SCORE - 0.001, 0.4)], CTX).hands).toEqual({});
  });

  it('a second hand whose label side is already taken is omitted', () => {
    const r = resolveHands([det('Left', 0.9, 0.7), det('Right', 0.9, 0.3)], { ...CTX, poseWrists: { right: { x: 0.7, y: 0.5 } } });
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.7, 9);
    expect(r.hands.left).toBeUndefined();
  });
});

describe('resolveHands flags', () => {
  it('flags a duplicate label on both hands and an overlap over it', () => {
    const apart = resolveHands([det('Left', 0.9, 0.1), det('Left', 0.9, 0.7)], CTX);
    expect(apart.flags).toEqual({ left: 'duplicate-label', right: 'duplicate-label' });
    expect(apart.overlap).toBe(false);
    const together = resolveHands([det('Left', 0.9, 0.5), det('Left', 0.9, 0.51)], CTX);
    expect(together.flags).toEqual({ left: 'overlap', right: 'overlap' });
    expect(together.overlap).toBe(true);
  });

  it('has no flags for two clear hands with different labels', () => {
    expect(resolveHands([det('Left', 0.9, 0.1), det('Right', 0.9, 0.7)], CTX).flags).toEqual({});
  });

  it('flags overlap exactly from HAND_OVERLAP_IOU: IoU is (w - s) / (w + s) for two w-wide squares s apart', () => {
    const w = 0.2;
    const shiftAt = (iou: number) => (w * (1 - iou)) / (1 + iou);
    const s = shiftAt(HAND_OVERLAP_IOU);
    const a = rect('Left', 0.1, w);
    expect(boxIou(a.landmarks, rect('Right', 0.1 + s, w).landmarks, 1)).toBeCloseTo(HAND_OVERLAP_IOU, 9);
    const inside = resolveHands([a, rect('Right', 0.1 + s - 0.001, w)], CTX);
    expect(inside.overlap).toBe(true);
    const outside = resolveHands([a, rect('Right', 0.1 + s + 0.001, w)], CTX);
    expect(outside.overlap).toBe(false);
    expect(outside.flags).toEqual({});
  });

  it('boxIou is 0 for apart or degenerate boxes and 1 for the same box', () => {
    const a = rect('Left', 0.1, 0.2).landmarks;
    expect(boxIou(a, rect('Left', 0.6, 0.2).landmarks, 1)).toBe(0);
    expect(boxIou(a, a, 1)).toBeCloseTo(1, 12);
    const dot: Point3[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    expect(boxIou(dot, dot, 1)).toBe(0);
  });
});

describe('resolveHands invariants', () => {
  const hand = fc.record({
    label: fc.constantFrom('Left' as const, 'Right' as const),
    score: fc.double({ min: 0, max: 1, noNaN: true }),
    x: fc.double({ min: 0, max: 0.8, noNaN: true }),
    y: fc.double({ min: 0.1, max: 0.8, noNaN: true }),
  });
  const wrist = fc.option(fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }) }), { nil: undefined });
  const prev = fc.option(fc.record({ wrist: fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.constant(0.5) }), t: fc.integer({ min: 0, max: 1000 }) }), { nil: undefined });

  it('property: each side holds one set, every set is one detected hand used once, at most two come out of any number of detections, and the result is deterministic', () => {
    fc.assert(
      fc.property(fc.array(hand, { maxLength: 4 }), wrist, wrist, prev, prev, fc.double({ min: 0.75, max: 2, noNaN: true }), (hs, wl, wr, pl, pr, aspect) => {
        const detected = hs.map((h) => det(h.label, h.score, h.x, h.y));
        const ctx: HandResolveContext = {
          aspect,
          t: 1000,
          poseWrists: { ...(wl ? { left: wl } : {}), ...(wr ? { right: wr } : {}) },
          previous: { ...(pl ? { left: pl } : {}), ...(pr ? { right: pr } : {}) },
        };
        const a = resolveHands(detected, ctx);
        expect(resolveHands(detected, ctx)).toEqual(a);
        const sets = [a.hands.left, a.hands.right].filter((s) => s !== undefined);
        expect(sets.length).toBeLessThanOrEqual(Math.min(2, detected.length));
        // Every output set matches the landmarks of one detected hand, and no detected hand appears twice.
        const sources = sets.map((s) => detected.findIndex((d) => d.landmarks.every((p, i) => s[i]?.x === p.x && s[i]?.y === p.y)));
        expect(sources.every((i) => i >= 0)).toBe(true);
        expect(new Set(sources).size === sources.length || detected.some((d, i) => detected.some((e, j) => i !== j && d.landmarks[0]?.x === e.landmarks[0]?.x && d.landmarks[0]?.y === e.landmarks[0]?.y))).toBe(true);
        // Flags only name sides that have hands.
        for (const side of ['left', 'right'] as const) if (a.flags[side]) expect(a.hands[side]).toBeDefined();
      }),
    );
  });

  it('keeps the two highest-scoring of more than two detections, in their original order', () => {
    const r = resolveHands([det('Left', 0.9, 0.1), det('Right', 0.5, 0.45), det('Right', 0.8, 0.7)], CTX);
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.7, 9);
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.1, 9);
  });

  it('sets each landmark visibility to the hand score clamped to 0..1', () => {
    const r = resolveHands([det('Right', 1.4, 0.3)], CTX);
    expect(r.hands.right?.every((p) => p.visibility === 1)).toBe(true);
  });
});

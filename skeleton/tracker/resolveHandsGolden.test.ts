import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { handPoints } from '../../tests/fixtures/handTestSupport';
import { HAND_POSE_WRIST_MAX_DIST } from '../constants';
import { resolveHands, type DetectedHand } from './hands';

// camera-mirror-fix, task 2.1 (clauses 3.1, 3.3; P-M17, P-F6 style): the paths of `resolveHands` that do not depend on the MediaPipe label must give the same
// answer after the label change in task 3.3. The reference below is a separate, label-free copy of the rules written from the design of hand-overlap-tracking:
//   tier 1: each hand goes to the side of its nearest visible pose wrist (aspect-corrected distance, within HAND_POSE_WRIST_MAX_DIST);
//   tier 3 with two hands and no pose: the hand with the larger wrist x is the learner's left hand (in the un-mirrored image the learner's left is on the right).
// Cases that read the label (a single hand, identical wrists) are not here: they are the ones task 3.3 is allowed to change.

const ASPECT = 4 / 3;
const det = (label: 'Left' | 'Right', score: number, x: number, y = 0.5): DetectedHand => ({ label, score, landmarks: handPoints(x, y) });
const labelArb = fc.constantFrom<'Left' | 'Right'>('Left', 'Right');
const scoreArb = fc.double({ min: 0, max: 1, noNaN: true });

/** Which side each detected hand lands on in the output, found by the wrist x it carries. */
function sidesByWristX(r: ReturnType<typeof resolveHands>): Record<string, 'left' | 'right'> {
  const out: Record<string, 'left' | 'right'> = {};
  if (r.hands.left?.[0]) out[r.hands.left[0].x.toFixed(9)] = 'left';
  if (r.hands.right?.[0]) out[r.hands.right[0].x.toFixed(9)] = 'right';
  return out;
}

describe('camera-mirror-fix preservation: resolveHands paths that ignore the label', () => {
  it('golden: two well-separated hands with real, different labels give left at the larger x, right at the smaller x, and no flags', () => {
    const r = resolveHands([det('Right', 0.95, 0.2), det('Left', 0.95, 0.75)], { aspect: ASPECT, t: 100 });
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.2, 9);
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.75, 9);
    expect(r.flags).toEqual({});
  });

  it('golden: two well-separated hands with the same label are both kept on the sides the position gives, and both are flagged duplicate-label', () => {
    const r = resolveHands([det('Left', 0.95, 0.2), det('Left', 0.95, 0.75)], { aspect: ASPECT, t: 100 });
    expect(r.hands.right?.[0]?.x).toBeCloseTo(0.2, 9);
    expect(r.hands.left?.[0]?.x).toBeCloseTo(0.75, 9);
    expect(r.flags).toEqual({ left: 'duplicate-label', right: 'duplicate-label' });
  });

  it('golden: with pose wrists, a hand goes to the side of its own wrist whatever its label says', () => {
    const wrists = { left: { x: 0.75, y: 0.5 }, right: { x: 0.2, y: 0.5 } };
    for (const labels of [['Left', 'Right'], ['Right', 'Left'], ['Left', 'Left'], ['Right', 'Right']] as const) {
      const r = resolveHands([det(labels[0], 0.9, 0.75), det(labels[1], 0.9, 0.2)], { aspect: ASPECT, t: 100, poseWrists: wrists });
      expect(r.hands.left?.[0]?.x, labels.join()).toBeCloseTo(0.75, 9);
      expect(r.hands.right?.[0]?.x, labels.join()).toBeCloseTo(0.2, 9);
    }
  });

  it('property: two hands at least 0.3 apart and no pose give the larger wrist x to the left, whatever the labels, scores and order', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.02, max: 0.5, noNaN: true }), fc.double({ min: 0.3, max: 0.45, noNaN: true }), fc.double({ min: 0.3, max: 0.7, noNaN: true }), labelArb, labelArb, scoreArb, scoreArb, fc.boolean(), (a, gap, y, la, lb, sa, sb, reversed) => {
        const b = Math.min(0.98, a + gap);
        const detected = [det(la, sa, a, y), det(lb, sb, b, y)];
        if (reversed) detected.reverse();
        const sides = sidesByWristX(resolveHands(detected, { aspect: ASPECT, t: 100 }));
        // The reference: the smaller x is the learner's right hand and the larger x is the learner's left hand.
        expect(sides[a.toFixed(9)]).toBe('right');
        expect(sides[b.toFixed(9)]).toBe('left');
      }),
    );
  });

  it('property: with two visible pose wrists, each hand goes to the side of its nearest wrist, whatever the labels, scores and order', () => {
    const offset = fc.record({ dx: fc.double({ min: -0.03, max: 0.03, noNaN: true }), dy: fc.double({ min: -0.03, max: 0.03, noNaN: true }) });
    fc.assert(
      fc.property(fc.double({ min: 0.05, max: 0.3, noNaN: true }), fc.double({ min: 0.6, max: 0.95, noNaN: true }), fc.double({ min: 0.3, max: 0.7, noNaN: true }), offset, offset, labelArb, labelArb, scoreArb, scoreArb, fc.boolean(), fc.boolean(), (xr, xl, y, oa, ob, la, lb, sa, sb, reversed, crossed) => {
        // Pose wrists: the learner's right wrist at xr (image left), the left wrist at xl. `crossed` swaps which hand is near which wrist's side,
        // so the test also covers a pose that disagrees with the position rule: the pose wins.
        const wrists = crossed ? { left: { x: xr, y }, right: { x: xl, y } } : { left: { x: xl, y }, right: { x: xr, y } };
        const nearRight = { x: xr + oa.dx, y: y + oa.dy };
        const nearLeft = { x: xl + ob.dx, y: y + ob.dy };
        const detected = [det(la, sa, nearRight.x, nearRight.y), det(lb, sb, nearLeft.x, nearLeft.y)];
        if (reversed) detected.reverse();
        const sides = sidesByWristX(resolveHands(detected, { aspect: ASPECT, t: 100, poseWrists: wrists }));
        // Reference: aspect-corrected nearest pose wrist, inside HAND_POSE_WRIST_MAX_DIST (the offsets above are well inside it).
        const dist = (h: { x: number; y: number }, w: { x: number; y: number }): number => Math.hypot((h.x - w.x) * ASPECT, h.y - w.y);
        expect(dist(nearRight, wrists.left) < HAND_POSE_WRIST_MAX_DIST || dist(nearRight, wrists.right) < HAND_POSE_WRIST_MAX_DIST).toBe(true);
        const refSide = (h: { x: number; y: number }): 'left' | 'right' => (dist(h, wrists.left) <= dist(h, wrists.right) ? 'left' : 'right');
        expect(sides[nearRight.x.toFixed(9)]).toBe(refSide(nearRight));
        expect(sides[nearLeft.x.toFixed(9)]).toBe(refSide(nearLeft));
      }),
    );
  });
});

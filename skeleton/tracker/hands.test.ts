import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { handResultOf, poseWithWrists, HAND_POSE_WRIST_MAX_DIST } from '../../tests/fixtures/handTestSupport';
import type { LandmarkerName } from '../types/frame';
import { requiredParts } from './confidence';
import { toLandmarkFrame } from './convert';

// hand-overlap-tracking, task 1.6: P-H2. With visible pose wrists, each hand goes to the side of its nearest pose wrist,
// whatever MediaPipe's label says (requirements 1.5, 2.4). Expected failure until the fix (task 4.1); convert to `it` in task 8.1.

const DECLARED: LandmarkerName[] = ['pose', 'hands'];
const ASPECT = 4 / 3;
const label = fc.constantFrom('Left', 'Right');
const score = fc.double({ min: 0, max: 1, noNaN: true });
/** Offset of a hand's wrist from its pose wrist: well inside HAND_POSE_WRIST_MAX_DIST. */
const offset = fc.record({ dx: fc.double({ min: -0.03, max: 0.03, noNaN: true }), dy: fc.double({ min: -0.03, max: 0.03, noNaN: true }) });

describe('P-H2: label resolution never swaps anatomy when pose wrists are present', () => {
  it.fails('each hand is output on the side of its nearest pose wrist, for any labels and scores', () => {
    fc.assert(
      fc.property(
        fc.record({
          // Wrists at least 0.2 apart horizontally (image-width units), in either order, so the nearest wrist is unambiguous.
          xa: fc.double({ min: 0.05, max: 0.45, noNaN: true }),
          xb: fc.double({ min: 0.65, max: 0.95, noNaN: true }),
          crossed: fc.boolean(),
          ya: fc.double({ min: 0.3, max: 0.7, noNaN: true }),
          yb: fc.double({ min: 0.3, max: 0.7, noNaN: true }),
          oa: offset,
          ob: offset,
          labelA: label,
          labelB: label,
          scoreA: score,
          scoreB: score,
          reversedOrder: fc.boolean(),
        }),
        (s) => {
          const leftWrist = s.crossed ? { x: s.xa, y: s.ya } : { x: s.xb, y: s.yb };
          const rightWrist = s.crossed ? { x: s.xb, y: s.yb } : { x: s.xa, y: s.ya };
          // Hand 1 is placed near the anatomical left wrist, hand 2 near the right wrist.
          const h1 = { x: leftWrist.x + (s.crossed ? s.oa.dx : s.ob.dx), y: leftWrist.y + (s.crossed ? s.oa.dy : s.ob.dy) };
          const h2 = { x: rightWrist.x + (s.crossed ? s.ob.dx : s.oa.dx), y: rightWrist.y + (s.crossed ? s.ob.dy : s.oa.dy) };
          const specs = [
            { label: s.labelA, score: s.scoreA, x: h1.x, y: h1.y },
            { label: s.labelB, score: s.scoreB, x: h2.x, y: h2.y },
          ];
          if (s.reversedOrder) specs.reverse();
          const frame = toLandmarkFrame({
            t: 100,
            aspect: ASPECT,
            declared: DECLARED,
            required: requiredParts(DECLARED, undefined, 'body'),
            pose: poseWithWrists({ left: leftWrist, right: rightWrist }),
            hands: handResultOf(...specs),
          });

          // Independent reference: nearest pose wrist by plain Euclidean distance on aspect-corrected coordinates.
          const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * ASPECT, a.y - b.y);
          for (const h of [h1, h2]) {
            const nearest = dist(h, leftWrist) <= dist(h, rightWrist) ? 'left' : 'right';
            expect(Math.min(dist(h, leftWrist), dist(h, rightWrist))).toBeLessThanOrEqual(HAND_POSE_WRIST_MAX_DIST);
            const out = frame.hands?.[nearest]?.[0];
            expect(out, `hand at (${h.x}, ${h.y}) should be on the ${nearest}`).toBeDefined();
            expect(out?.x).toBeCloseTo(h.x, 9);
            expect(out?.y).toBeCloseTo(h.y, 9);
          }
        },
      ),
    );
  });

  // Passes today and after: with consistent labels (swapped MediaPipe label rule) the pose-based answer equals the label-based one.
  it('guard: when the label agrees with the pose wrists the hands are on the same sides', () => {
    const frame = toLandmarkFrame({
      t: 100,
      aspect: ASPECT,
      declared: DECLARED,
      required: requiredParts(DECLARED, undefined, 'body'),
      pose: poseWithWrists({ left: { x: 0.8, y: 0.5 }, right: { x: 0.2, y: 0.5 } }),
      hands: handResultOf({ label: 'Right', score: 0.95, x: 0.8 }, { label: 'Left', score: 0.95, x: 0.2 }),
    });
    expect(frame.hands?.left?.[0]?.x).toBeCloseTo(0.8, 9);
    expect(frame.hands?.right?.[0]?.x).toBeCloseTo(0.2, 9);
  });
});

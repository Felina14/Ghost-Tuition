import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { handResultOfSynthetic, realLabel, syntheticHand } from '../../tests/arbitraries';
import { handResultOf, poseWithWrists, HAND_POSE_WRIST_MAX_DIST } from '../../tests/fixtures/handTestSupport';
import { HAND_LABEL_MIN_SCORE } from '../constants';
import type { HandsOf, Landmark } from '../types/frame';
import type { HandResultLike } from './landmarkers';
import type { LandmarkerName } from '../types/frame';
import { requiredParts } from './confidence';
import { toLandmarkFrame } from './convert';
import { resolveHands, toAnatomicalSide } from './hands';

// hand-overlap-tracking, task 1.6: P-H2. With visible pose wrists, each hand goes to the side of its nearest pose wrist,
// whatever MediaPipe's label says (requirements 1.5, 2.4). Was an expected failure until the fix (task 4.1).

const DECLARED: LandmarkerName[] = ['pose', 'hands'];
const ASPECT = 4 / 3;
const label = fc.constantFrom('Left', 'Right');
const score = fc.double({ min: 0, max: 1, noNaN: true });
/** Offset of a hand's wrist from its pose wrist: well inside HAND_POSE_WRIST_MAX_DIST. */
const offset = fc.record({ dx: fc.double({ min: -0.03, max: 0.03, noNaN: true }), dy: fc.double({ min: -0.03, max: 0.03, noNaN: true }) });

describe('P-H2: label resolution never swaps anatomy when pose wrists are present', () => {
  it('each hand is output on the side of its nearest pose wrist, for any labels and scores', () => {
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

  // Passes before and after: with consistent labels (the real label of each hand) the pose-based answer equals the label-based one.
  it('guard: when the label agrees with the pose wrists the hands are on the same sides', () => {
    const frame = toLandmarkFrame({
      t: 100,
      aspect: ASPECT,
      declared: DECLARED,
      required: requiredParts(DECLARED, undefined, 'body'),
      pose: poseWithWrists({ left: { x: 0.8, y: 0.5 }, right: { x: 0.2, y: 0.5 } }),
      hands: handResultOf({ label: realLabel('left'), score: 0.95, x: 0.8 }, { label: realLabel('right'), score: 0.95, x: 0.2 }),
    });
    expect(frame.hands?.left?.[0]?.x).toBeCloseTo(0.8, 9);
    expect(frame.hands?.right?.[0]?.x).toBeCloseTo(0.2, 9);
  });
});

// ---- hand-overlap-tracking, task 2: preservation tests (pass before and after the fix) ----------------------------------

// 2.1. Independent reference: a copy of the OLD `labelHands` rule, written from the old design (Req 1.4, 1.8 and skeleton-core
// decisions 5 and 6), with the label conversion of camera-mirror-fix 3.3 (no swap: a real hand's label names the learner's own hand, `realLabel`; the
// old rule swapped it, which was the bug): a hand whose
// score is below HAND_LABEL_MIN_SCORE is omitted, two hands with the same label are both omitted, and each landmark's
// visibility is the score clamped to 0..1. It lives only in this test and is never imported by the code under test.
function oldLabelHands(result: HandResultLike): HandsOf<Landmark> {
  const detected = result.landmarks.map((landmarks, i) => ({ landmarks, label: result.handedness[i]?.[0]?.categoryName, score: result.handedness[i]?.[0]?.score ?? 0 }));
  const labelled = detected.filter((h) => h.label === 'Left' || h.label === 'Right');
  const out: { left?: Landmark[]; right?: Landmark[] } = {};
  for (const h of labelled) {
    if (labelled.filter((o) => o.label === h.label).length !== 1 || !(h.score >= HAND_LABEL_MIN_SCORE)) continue;
    const visibility = Math.min(1, Math.max(0, h.score));
    out[h.label === realLabel('left') ? 'left' : 'right'] = h.landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility }));
  }
  return out;
}

describe('P-H6: well-separated, differently-labelled hands and no gap give the old output', () => {
  const okScore = fc.double({ min: HAND_LABEL_MIN_SCORE, max: 1, noNaN: true });
  const y = fc.double({ min: 0.3, max: 0.7, noNaN: true });
  // Hand boxes are about 0.2 wide, so these ranges keep the two boxes apart (IoU 0) and the wrists more than 0.3 apart.
  const anatomicalLeftX = fc.double({ min: 0.6, max: 0.75, noNaN: true }); // larger x in the un-mirrored image
  const anatomicalRightX = fc.double({ min: 0.05, max: 0.3, noNaN: true });

  /**
   * DECISION: the arbitraries only generate labels that agree with the learner's geometry (the learner's left hand, on the larger x, has
   * `realLabel('left')`; the right hand, on the smaller x, `realLabel('right')`), which is the case where every source agrees. When a label contradicts the geometry the fix intentionally
   * differs from the old rule (design.md, label resolution tier 3), and that case is covered by P-H2 instead.
   */
  const scene = fc.oneof(
    fc.record({ kind: fc.constant('both' as const), xl: anatomicalLeftX, xr: anatomicalRightX, yl: y, yr: y, sl: okScore, sr: okScore, swapOrder: fc.boolean() }),
    fc.record({ kind: fc.constant('left-only' as const), xl: anatomicalLeftX, xr: anatomicalRightX, yl: y, yr: y, sl: okScore, sr: okScore, swapOrder: fc.boolean() }),
    fc.record({ kind: fc.constant('right-only' as const), xl: anatomicalLeftX, xr: anatomicalRightX, yl: y, yr: y, sl: okScore, sr: okScore, swapOrder: fc.boolean() }),
  );

  it.each([[true], [false]])('equals the reference landmark by landmark, with pose wrists consistent with the labels: %s', (withPose) => {
    fc.assert(
      fc.property(scene, (s) => {
        // Each hand carries the real label of its own side (camera-mirror-fix 3.3).
        const specs = [
          ...(s.kind !== 'right-only' ? [{ label: realLabel('left'), score: s.sl, x: s.xl, y: s.yl }] : []),
          ...(s.kind !== 'left-only' ? [{ label: realLabel('right'), score: s.sr, x: s.xr, y: s.yr }] : []),
        ];
        if (s.swapOrder) specs.reverse();
        const hands = handResultOf(...specs);
        const declared: LandmarkerName[] = withPose ? ['pose', 'hands'] : ['hands'];
        const frame = toLandmarkFrame({
          t: 100,
          aspect: ASPECT,
          declared,
          required: requiredParts(declared, undefined, withPose ? 'body' : 'hand'),
          // Both wrists are always given with pose, the missing hand's wrist far from the visible one.
          ...(withPose ? { pose: poseWithWrists({ left: { x: s.xl, y: s.yl }, right: { x: s.xr, y: s.yr } }) } : {}),
          hands,
        });
        expect(frame.hands ?? {}).toEqual(oldLabelHands(hands));
        expect((frame as { handFlags?: unknown }).handFlags).toBeUndefined();
      }),
    );
  });
});

describe('a single hand that nothing can place', () => {
  // 2.4, requirement 3.3: no pose, no previous frame, handedness score below HAND_LABEL_MIN_SCORE: the hand is omitted.
  it('is omitted when its score is below HAND_LABEL_MIN_SCORE, for either label and any position', () => {
    fc.assert(
      fc.property(fc.constantFrom('Left', 'Right'), fc.double({ min: 0, max: HAND_LABEL_MIN_SCORE - 1e-6, noNaN: true }), fc.double({ min: 0.05, max: 0.75, noNaN: true }), (label, score, x) => {
        const f = toLandmarkFrame({ t: 1, aspect: ASPECT, declared: ['hands'], required: requiredParts(['hands'], undefined, 'hand'), hands: handResultOf({ label, score, x }) });
        expect(f.hands).toBeUndefined();
        expect(f.parts.leftHand.detected || f.parts.rightHand.detected).toBe(false);
      }),
    );
  });

  it('is kept when its score is exactly HAND_LABEL_MIN_SCORE (the old boundary)', () => {
    const f = toLandmarkFrame({ t: 1, aspect: ASPECT, declared: ['hands'], required: requiredParts(['hands'], undefined, 'hand'), hands: handResultOf({ label: realLabel('right'), score: HAND_LABEL_MIN_SCORE, x: 0.3 }) });
    expect(f.hands?.right).toBeDefined();
    expect(f.hands?.left).toBeUndefined();
  });
});

// ---- camera-mirror-fix, task 1.2: bug 2, the hand label is inverted for a single hand with no pose wrist ------------------------------------
// Felina's real right hand arrived as `left`. The abacus declares only `hands`, so there is no pose wrist and one hand depends on the label alone.
// Reproductions of camera-mirror-fix 1.4, 1.5 and 1.6, normal tests since task 3.3: the label conversion reads HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT (no swap).
describe('camera-mirror-fix: hand labels agree with where the real hand is', () => {
  const convert = (...hands: ReturnType<typeof syntheticHand>[]) =>
    toLandmarkFrame({ t: 100, aspect: 4 / 3, declared: ['hands'], required: requiredParts(['hands'], ['right'], 'hand'), hands: handResultOfSynthetic(...hands) });

  // repro of (fixed by task 3.3) camera-mirror-fix 1.4
  it('a real right hand alone at the learner\'s right (raw x 0.2, no pose) is the right hand', () => {
    const frame = convert(syntheticHand('right', 0.2, 0.6));
    expect(Object.keys(frame.hands ?? {})).toEqual(['right']);
  });

  // repro of (fixed by task 3.3) camera-mirror-fix 1.4
  it('a real left hand alone at the learner\'s left (raw x 0.8, no pose) is the left hand', () => {
    const frame = convert(syntheticHand('left', 0.8, 0.6));
    expect(Object.keys(frame.hands ?? {})).toEqual(['left']);
  });

  // repro of (fixed by task 3.3) camera-mirror-fix 1.4 (P-M5): the one-hand label rule and the two-hand position rule must give the same side for each hand.
  it('P-M5: for two well-separated real hands the label rule and the position rule give the same side', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.05, max: 0.4, noNaN: true }), fc.double({ min: 0.6, max: 0.95, noNaN: true }), fc.double({ min: 0.3, max: 0.7, noNaN: true }), (xRight, xLeft, y) => {
        const right = syntheticHand('right', xRight, y); // the learner's right hand is on the image's left
        const left = syntheticHand('left', xLeft, y);
        const toDetected = (h: ReturnType<typeof syntheticHand>) => ({ label: h.label, score: h.score, landmarks: h.landmarks.map((p) => ({ ...p })) });
        const byPosition = resolveHands([toDetected(right), toDetected(left)], { aspect: 4 / 3, t: 100 }).hands;
        // The position rule: the larger wrist x is the learner's left hand, whatever the labels say.
        expect(byPosition.right?.[0]?.x).toBeCloseTo(xRight, 9);
        expect(byPosition.left?.[0]?.x).toBeCloseTo(xLeft, 9);
        // The label rule, used for a single hand, must name the same side for the same real hand.
        expect(toAnatomicalSide(right.label)).toBe('right');
        expect(toAnatomicalSide(left.label)).toBe('left');
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MIN_FEATURE_VISIBLE_FRAMES,
  POSE_CONTACT_DISTANCE,
  bodyFrame,
  flagsOf,
  handFrame,
  poseVisibilityOf,
  withHandFlags,
  withPoseVisibility,
  type TestHandFlag,
  type TestHandFlags,
} from '../../tests/fixtures/handTestSupport';
import { CONFIDENCE_THRESHOLD, UNCERTAIN_MARGIN } from '../constants';
import * as coachText from '../coach/text';
import { initialLessonState, reduceLesson } from '../lesson/engine';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { CheckResult, MistakeEvent } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import * as real from './features';
import type { ContactState, FeatureSpec, FeatureVerdict } from './features';
import type { PartSpec } from './landmarks';
import { comparePose } from './pose';

// hand-overlap-tracking, tasks 1.8 and 1.9: P-H7 (occluded or held frames never decide handshape), P-H8 (pose-derived features
// ignore hand flags) and P-H9 (a feature that was never seen gives `uncertain`, naming it). The helpers do not exist yet:
// `skeleton/checker/features.ts` is a stub that throws, so the `it.fails` tests below fail today with "not implemented".
// To prove that the properties themselves are satisfiable, each one is also run against a small reference implementation
// that lives in this file ("test sanity" tests, normal `it`). After task 5.1, convert the `it.fails` tests to `it` (task 8.1)
// and keep or drop the sanity tests.

interface Impl {
  readonly judgeFeatures: (
    frames: readonly NormalisedFrame[],
    features: readonly FeatureSpec[],
    judge: (visible: readonly NormalisedFrame[], feature: FeatureSpec) => FeatureVerdict,
  ) => CheckResult;
  readonly contactFromPose: (frame: NormalisedFrame, pair: { readonly a: PartSpec; readonly b: PartSpec }, maxDist?: number) => ContactState;
}

type WithUnseen = { readonly status: 'uncertain'; readonly unseen: readonly { readonly feature: string; readonly bodyPart: string }[] };

/** The result as the design describes it: `uncertain` may carry `unseen`. */
const asResult = (r: CheckResult): CheckResult | WithUnseen => r as CheckResult | WithUnseen;

// ---- reference implementation (test sanity only) ----------------------------------------------

function refVisible(frame: NormalisedFrame, feature: FeatureSpec): boolean {
  return feature.parts.every((part) => {
    switch (part.source) {
      case 'leftHand':
      case 'rightHand': {
        const side = part.source === 'leftHand' ? 'left' : 'right';
        return frame.hands?.[side] !== undefined && flagsOf(frame)?.[side] === undefined;
      }
      case 'pose': {
        const vis = poseVisibilityOf(frame);
        return frame.mode === 'body' && vis !== undefined && part.indices.every((i) => (vis[i] ?? 0) >= CONFIDENCE_THRESHOLD);
      }
      case 'face':
        return frame.mode === 'body' && frame.face !== undefined;
    }
  });
}

const referenceImpl: Impl = {
  judgeFeatures(frames, features, judge) {
    const unseen: { feature: string; bodyPart: string }[] = [];
    const visible = new Map<string, readonly NormalisedFrame[]>();
    for (const f of features) {
      const v = frames.filter((fr) => refVisible(fr, f));
      visible.set(f.name, v);
      if (v.length < MIN_FEATURE_VISIBLE_FRAMES) unseen.push({ feature: f.name, bodyPart: f.bodyPart });
    }
    if (unseen.length > 0) return { status: 'uncertain', unseen } as unknown as CheckResult;
    let sawUncertain = false;
    for (const f of features) {
      const verdict = judge(visible.get(f.name) ?? [], f);
      if (verdict.status === 'mismatch') return { status: 'mistake', mistake: verdict.mistake };
      if (verdict.status === 'uncertain') sawUncertain = true;
    }
    return sawUncertain ? { status: 'uncertain' } : { status: 'correct' };
  },
  contactFromPose(frame, pair, maxDist = POSE_CONTACT_DISTANCE) {
    const vis = poseVisibilityOf(frame);
    if (frame.mode !== 'body' || !vis) return 'unknown';
    const ia = pair.a.indices[0] ?? 0;
    const ib = pair.b.indices[0] ?? 0;
    if ((vis[ia] ?? 0) < CONFIDENCE_THRESHOLD || (vis[ib] ?? 0) < CONFIDENCE_THRESHOLD) return 'unknown';
    const a = frame.pose[ia] as Point3;
    const b = frame.pose[ib] as Point3;
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    return d <= maxDist ? 'contact' : d <= maxDist + UNCERTAIN_MARGIN ? 'unknown' : 'apart';
  },
};

// ---- fixtures -----------------------------------------------------------------------------

const ALL = (n: number) => Array.from({ length: n }, (_, i) => i);
const RIGHT_HAND_FEATURE: FeatureSpec = { name: 'handshape-right', bodyPart: 'right hand', parts: [{ name: 'right hand', source: 'rightHand', indices: ALL(21) }] };
const LEFT_HAND_FEATURE: FeatureSpec = { name: 'handshape-left', bodyPart: 'left hand', parts: [{ name: 'left hand', source: 'leftHand', indices: ALL(21) }] };
const POSE_FEATURE: FeatureSpec = { name: 'location', bodyPart: 'arms', parts: [{ name: 'wrists and elbows', source: 'pose', indices: [13, 14, 15, 16] }] };
const LEFT_WRIST: PartSpec = { name: 'left wrist', source: 'pose', indices: [15] };
const RIGHT_WRIST: PartSpec = { name: 'right wrist', source: 'pose', indices: [16] };

const MISTAKE: MistakeEvent = { code: 'shape', bodyPart: 'right hand', expected: 'open', actual: 'closed', hint: 'open it' };

const coord = fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true });
const point: fc.Arbitrary<Point3> = fc.record({ x: coord, y: coord, z: coord });
const hand: fc.Arbitrary<readonly Point3[]> = fc.array(point, { minLength: 21, maxLength: 21 });
const flagKind: fc.Arbitrary<TestHandFlag> = fc.constantFrom('held', 'overlap', 'duplicate-label');
const flagsArb: fc.Arbitrary<TestHandFlags | undefined> = fc.option(
  fc.oneof(
    flagKind.map((k): TestHandFlags => ({ left: k })),
    flagKind.map((k): TestHandFlags => ({ right: k })),
    flagKind.map((k): TestHandFlags => ({ left: k, right: k })),
  ),
  { nil: undefined, freq: 2 },
);

/** A judge that depends on the landmarks it receives: the mean wrist x of the right hand decides match or mismatch. */
function wristJudge(seen?: NormalisedFrame[]) {
  return (visible: readonly NormalisedFrame[], _feature: FeatureSpec): FeatureVerdict => {
    seen?.push(...visible);
    const xs = visible.map((f) => f.hands?.right?.[0]?.x ?? 0);
    const mean = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    return mean > 0 ? { status: 'mismatch', mistake: MISTAKE } : { status: 'match' };
  };
}

const toResult = (v: FeatureVerdict): CheckResult => (v.status === 'match' ? { status: 'correct' } : v.status === 'mismatch' ? { status: 'mistake', mistake: v.mistake } : { status: 'uncertain' });

// ---- P-H7 ---------------------------------------------------------------------------------

interface Slot {
  readonly left: readonly Point3[] | undefined;
  readonly right: readonly Point3[] | undefined;
  readonly flags: TestHandFlags | undefined;
  readonly garbage: readonly Point3[];
}
const slotArb: fc.Arbitrary<Slot> = fc.record({
  left: fc.option(hand, { nil: undefined }),
  right: fc.option(hand, { nil: undefined, freq: 8 }),
  flags: flagsArb,
  garbage: hand,
});
const windowArb = fc.array(slotArb, { minLength: 1, maxLength: 12 });

const frameOf = (s: Slot, i: number, replaceFlaggedRight = false): NormalisedFrame => {
  const right = replaceFlaggedRight && s.flags?.right !== undefined && s.right !== undefined ? s.garbage : s.right;
  return withHandFlags(handFrame(i * 50, { ...(s.left ? { left: s.left } : {}), ...(right ? { right } : {}) }), s.flags);
};

function handshapeProperty(impl: Impl): void {
  fc.assert(
    fc.property(windowArb, (slots) => {
      const frames = slots.map((s, i) => frameOf(s, i));
      const seen: NormalisedFrame[] = [];
      const result = impl.judgeFeatures(frames, [RIGHT_HAND_FEATURE], wristJudge(seen));

      // 4. The judge never receives a frame in which that hand is flagged or missing.
      for (const f of seen) {
        expect(flagsOf(f)?.right).toBeUndefined();
        expect(f.hands?.right).toBeDefined();
      }

      // 1. Invariance: replacing the landmarks of flagged frames of that hand changes nothing.
      const mutated = slots.map((s, i) => frameOf(s, i, true));
      expect(asResult(impl.judgeFeatures(mutated, [RIGHT_HAND_FEATURE], wristJudge()))).toEqual(asResult(result));

      // 2 and 3. Reference: judge only the frames the test itself selects as clear.
      const clear = frames.filter((f) => f.hands?.right !== undefined && flagsOf(f)?.right === undefined);
      if (clear.length < MIN_FEATURE_VISIBLE_FRAMES) {
        // 3. Fewer than MIN_FEATURE_VISIBLE_FRAMES clear frames: uncertain, naming the feature, never correct or mistake.
        expect(asResult(result)).toEqual({ status: 'uncertain', unseen: [{ feature: RIGHT_HAND_FEATURE.name, bodyPart: RIGHT_HAND_FEATURE.bodyPart }] });
      } else {
        expect(asResult(result)).toEqual(toResult(wristJudge()(clear, RIGHT_HAND_FEATURE)));
      }
    }),
  );
}

describe('P-H7: occluded or held frames never decide handshape', () => {
  it('test sanity: the property holds for the reference implementation', () => {
    handshapeProperty(referenceImpl);
  });

  it.fails('the skeleton helper `judgeFeatures` never lets flagged frames decide a hand-derived feature', () => {
    handshapeProperty(real);
  });

  // Defect 1.4 through an existing helper: a held right hand whose (stale or garbage) landmarks equal the target is a "match" today.
  it.fails('comparePose does not match a hand part from a held or occluded hand', () => {
    const pts = ALL(21).map((i) => ({ x: i / 10, y: 0.2, z: 0 }));
    const frame = withHandFlags(handFrame(0, { right: pts }), { right: 'held' });
    const target = handFrame(0, { right: pts });
    const out = comparePose(frame, target, { parts: [{ name: 'right hand', source: 'rightHand', indices: ALL(21), tolerance: 0.3 }] });
    expect(out.status).toBe('uncertain');
  });
});

// ---- P-H8 ---------------------------------------------------------------------------------

interface PoseSlot {
  readonly pose: readonly Point3[];
  readonly vis: readonly number[];
  readonly dist: number;
  readonly flags: TestHandFlags | undefined;
  readonly garbageLeft: readonly Point3[];
  readonly garbageRight: readonly Point3[];
}
const visArb = fc.array(fc.constantFrom(0.9, 0.95, 0.2), { minLength: 33, maxLength: 33 });
// Mostly visible, so that the results are `correct` or `mistake` often enough to compare; sometimes not, to compare `uncertain` too.
const mostlyVisible = fc.oneof({ weight: 4, arbitrary: fc.constant(Array.from({ length: 33 }, () => 0.9)) }, { weight: 1, arbitrary: visArb });
const poseSlotArb: fc.Arbitrary<PoseSlot> = fc.record({
  pose: fc.array(point, { minLength: 33, maxLength: 33 }),
  vis: mostlyVisible,
  dist: fc.double({ min: 0, max: 0.8, noNaN: true }),
  flags: flagsArb,
  garbageLeft: hand,
  garbageRight: hand,
});

function poseFrame(s: PoseSlot, i: number, withHands: boolean): NormalisedFrame {
  const pose = s.pose.slice();
  const a = pose[15] as Point3;
  pose[16] = { x: a.x + s.dist, y: a.y, z: a.z }; // the wrist distance is chosen, so all three contact bands occur
  const base = bodyFrame(i * 50, pose, withHands ? { left: s.garbageLeft, right: s.garbageRight } : undefined);
  return withHandFlags(withPoseVisibility(base, s.vis), withHands ? s.flags : undefined);
}

const poseJudge = (visible: readonly NormalisedFrame[]): FeatureVerdict => {
  const xs = visible.map((f) => (f.mode === 'body' ? (f.pose[15]?.x ?? 0) : 0));
  const mean = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  return mean > 0 ? { status: 'mismatch', mistake: { ...MISTAKE, bodyPart: 'arms' } } : { status: 'match' };
};

function poseProperty(impl: Impl): void {
  fc.assert(
    fc.property(fc.array(poseSlotArb, { minLength: 1, maxLength: 10 }), (slots) => {
      const plain = slots.map((s, i) => poseFrame(s, i, false));
      const flagged = slots.map((s, i) => poseFrame(s, i, true));
      // Same pose-derived verdict with and without hand flags, whatever the hand landmarks are.
      expect(asResult(impl.judgeFeatures(flagged, [POSE_FEATURE], poseJudge))).toEqual(asResult(impl.judgeFeatures(plain, [POSE_FEATURE], poseJudge)));
      for (let i = 0; i < slots.length; i++) {
        const pair = { a: LEFT_WRIST, b: RIGHT_WRIST };
        const got = impl.contactFromPose(flagged[i] as NormalisedFrame, pair);
        expect(got).toBe(impl.contactFromPose(plain[i] as NormalisedFrame, pair));
        // Independent reference for contact: pose wrist distance and the named constants, in the test.
        const s = slots[i] as PoseSlot;
        const wristsVisible = (s.vis[15] ?? 0) >= CONFIDENCE_THRESHOLD && (s.vis[16] ?? 0) >= CONFIDENCE_THRESHOLD;
        const expected: ContactState = !wristsVisible ? 'unknown' : s.dist <= POSE_CONTACT_DISTANCE ? 'contact' : s.dist <= POSE_CONTACT_DISTANCE + UNCERTAIN_MARGIN ? 'unknown' : 'apart';
        expect(got).toBe(expected);
      }
    }),
  );
}

describe('P-H8: pose-derived features are judged identically with or without hand flags', () => {
  it('test sanity: the property holds for the reference implementation', () => {
    poseProperty(referenceImpl);
  });
  it.fails('the skeleton helpers judge location, contact and movement from the pose, whatever the hands are', () => {
    poseProperty(real);
  });
});

// ---- P-H9 ---------------------------------------------------------------------------------

const mixedSlot: fc.Arbitrary<PoseSlot & { left: boolean; right: boolean }> = fc
  .record({ slot: poseSlotArb, left: fc.boolean(), right: fc.boolean() })
  .map(({ slot, left, right }) => ({ ...slot, left, right }));

function unseenProperty(impl: Impl): void {
  const features = [RIGHT_HAND_FEATURE, LEFT_HAND_FEATURE, POSE_FEATURE];
  const alwaysMismatch = (): FeatureVerdict => ({ status: 'mismatch', mistake: MISTAKE });
  fc.assert(
    fc.property(fc.array(mixedSlot, { minLength: 1, maxLength: 10 }), (slots) => {
      const frames = slots.map((s, i) => {
        const hands = { ...(s.left ? { left: s.garbageLeft } : {}), ...(s.right ? { right: s.garbageRight } : {}) };
        return withHandFlags(withPoseVisibility(bodyFrame(i * 50, s.pose, hands), s.vis), s.flags);
      });
      // Reference visibility counts, written in the test.
      const handVisible = (f: NormalisedFrame, side: 'left' | 'right') => f.hands?.[side] !== undefined && flagsOf(f)?.[side] === undefined;
      const poseVisible = (f: NormalisedFrame) => [13, 14, 15, 16].every((i) => (poseVisibilityOf(f)?.[i] ?? 0) >= CONFIDENCE_THRESHOLD);
      const counts = [frames.filter((f) => handVisible(f, 'right')).length, frames.filter((f) => handVisible(f, 'left')).length, frames.filter(poseVisible).length];
      const expectedUnseen = features.filter((_, i) => (counts[i] as number) < MIN_FEATURE_VISIBLE_FRAMES).map((f) => ({ feature: f.name, bodyPart: f.bodyPart }));

      const result = asResult(impl.judgeFeatures(frames, features, alwaysMismatch));
      if (expectedUnseen.length > 0) {
        // Never `correct` and never `mistake`, even though every visible feature would be a mismatch.
        expect(result).toEqual({ status: 'uncertain', unseen: expectedUnseen });
      } else {
        expect(result.status).toBe('mistake');
      }
    }),
  );
}

describe('P-H9: a feature that was never seen gives uncertain, naming it', () => {
  it('test sanity: the property holds for the reference implementation', () => {
    unseenProperty(referenceImpl);
  });

  it.fails('the skeleton helper reports exactly the unseen features and never a mistake or correct then', () => {
    unseenProperty(real);
  });

  // `unseenCaption` is added by task 6.1. It is read through the module namespace so this file compiles before it exists.
  const unseenCaption = (coachText as unknown as Record<string, unknown>)['unseenCaption'] as
    | ((unseen: readonly { feature: string; bodyPart: string }[], coachName?: string) => string)
    | undefined;

  it.fails('the "could not see" caption is deterministic and names every unseen body part', () => {
    expect(typeof unseenCaption).toBe('function');
    const name = fc.stringMatching(/^[a-z]{3,10}( [a-z]{3,10})?$/);
    fc.assert(
      fc.property(fc.array(fc.record({ feature: name, bodyPart: name }), { minLength: 1, maxLength: 3 }), (unseen) => {
        const a = unseenCaption!(unseen, 'Bones');
        expect(unseenCaption!(unseen, 'Bones')).toBe(a);
        for (const u of unseen) expect(a).toContain(u.bodyPart);
      }),
    );
  });

  // Guard (passes today and after, requirement 3.11): `uncertain`, with or without `unseen`, leaves the lesson state untouched.
  it('guard: an uncertain result with unseen features leaves the lesson engine state unchanged', () => {
    const manifest: LessonManifest = {
      id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['full', 'none'],
      items: [{ id: 'a', label: 'a', recording: 'r/a.json', pass: { consecutiveCorrect: 2 } }],
      levels: [{ id: 'L1', items: ['a'] }],
    };
    const state = initialLessonState(manifest);
    const withUnseen = { status: 'uncertain', unseen: [{ feature: 'handshape-right', bodyPart: 'right hand' }] } as unknown as CheckResult;
    for (const result of [{ status: 'uncertain' } as CheckResult, withUnseen]) {
      const out = reduceLesson(state, { type: 'result', item: 'a', result }, manifest);
      expect(out.state).toBe(state);
      expect(out.effects).toEqual([]);
    }
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HAND_OVERLAP_IOU, handResultOf, withHandFlags, type TestHandFlag, type TestHandFlags } from '../../tests/fixtures/handTestSupport';
import { requiredParts } from '../tracker/confidence';
import { toLandmarkFrame } from '../tracker/convert';
import { normalise } from '../tracker/normalise';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { Checker, CheckResult } from '../types/judging';
import { runChecker } from './run';

// hand-overlap-tracking, task 1.4 and 1.5: a checker that does not declare `occlusionAware` must get `uncertain` for a window
// that contains a held, overlapping or duplicate-label hand (requirement 2.3, property P-H1). These were expected failures until
// the fix (tasks 4.4 and 5.4) and are normal tests now.

const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'c', bodyPart: 'right hand', expected: 'open', actual: 'closed', hint: 'open it' } };
const alwaysCorrect: Checker<null> = { check: () => ({ status: 'correct' }) };
const alwaysMistake: Checker<null> = { check: () => MISTAKE };

describe('overlapping hands and a checker that is not occlusion-aware', () => {
  // Defect 1.4: two hands with different labels that sit on top of each other are delivered as normal frames today.
  it('1.4: frames from two overlapping hands (IoU above HAND_OVERLAP_IOU) are judged uncertain, not correct', () => {
    const declared = ['hands'] as const;
    const required = requiredParts(declared, undefined, 'hand');
    const frames: NormalisedFrame[] = [];
    for (let i = 0; i < 6; i++) {
      // Wrists 0.02 apart and the same fan-out: the boxes nearly coincide (IoU far above HAND_OVERLAP_IOU).
      const raw = toLandmarkFrame({
        t: i * 50,
        aspect: 4 / 3,
        declared: [...declared],
        required,
        hands: handResultOf({ label: 'Left', score: 0.95, x: 0.5 }, { label: 'Right', score: 0.95, x: 0.52 }),
      });
      const n = normalise(raw, 'hand');
      expect(n.ok).toBe(true);
      if (n.ok) frames.push(n.frame);
    }
    expect(HAND_OVERLAP_IOU).toBeLessThan(1);
    expect(runChecker('always-correct', alwaysCorrect, frames, null)).toEqual({ status: 'uncertain' });
  });
});

const coord = fc.double({ min: -2, max: 2, noNaN: true, noDefaultInfinity: true });
const point: fc.Arbitrary<Point3> = fc.record({ x: coord, y: coord, z: coord });
const hand: fc.Arbitrary<readonly Point3[]> = fc.array(point, { minLength: 21, maxLength: 21 });
const flag: fc.Arbitrary<TestHandFlag> = fc.constantFrom('held', 'overlap', 'duplicate-label');
const flagSides: fc.Arbitrary<(sides: TestHandFlag) => TestHandFlags> = fc.constantFrom(
  (k: TestHandFlag) => ({ left: k }),
  (k: TestHandFlag) => ({ right: k }),
  (k: TestHandFlag) => ({ left: k, right: k }),
);

const frameArb = (t: number): fc.Arbitrary<NormalisedFrame> =>
  fc.record({ left: fc.option(hand, { nil: undefined }), right: fc.option(hand, { nil: undefined }) }).map(({ left, right }) => ({
    mode: 'hand' as const,
    t,
    confidence: 0.9,
    hands: { ...(left ? { left } : { left: hand0 }), ...(right ? { right } : {}) },
  }));
const hand0: readonly Point3[] = Array.from({ length: 21 }, (_, i) => ({ x: i * 0.1, y: 0, z: 0 }));

/** A window of 1 to 8 frames. */
const windowArb: fc.Arbitrary<NormalisedFrame[]> = fc.integer({ min: 1, max: 8 }).chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => frameArb(i * 50))).map((f) => f));

describe('P-H1: no correct or mistake from a checker that is not occlusion-aware, when a frame has an unreliable hand', () => {
  it('windows with a held, overlapping or duplicate-label hand are uncertain for an always-correct and an always-mistake checker', () => {
    fc.assert(
      fc.property(windowArb, fc.nat(), flag, flagSides, (frames, at, kind, sides) => {
        const i = at % frames.length;
        const flagged = frames.map((f, k) => (k === i ? withHandFlags(f, sides(kind)) : f));
        expect(runChecker('always-correct', alwaysCorrect, flagged, null)).toEqual({ status: 'uncertain' });
        expect(runChecker('always-mistake', alwaysMistake, flagged, null)).toEqual({ status: 'uncertain' });
      }),
    );
  });

  // Passes today and after (task 2.5, requirements 3.6, 3.9): windows without flags pass the checker's own result through
  // unchanged, for a checker that is not occlusion-aware and for one that declares `occlusionAware`.
  it('flag-free windows pass the checker result through unchanged, for aware and unaware checkers', () => {
    // `occlusionAware` is a field added by task 3.2, so the aware fixtures are built through a cast.
    const aware = (c: Checker<null>): Checker<null> => ({ ...c, occlusionAware: true }) as unknown as Checker<null>;
    fc.assert(
      fc.property(windowArb, (frames) => {
        for (const wrap of [(c: Checker<null>) => c, aware]) {
          expect(runChecker('always-correct', wrap(alwaysCorrect), frames, null)).toEqual({ status: 'correct' });
          expect(runChecker('always-mistake', wrap(alwaysMistake), frames, null)).toEqual(MISTAKE);
        }
      }),
    );
  });
});

describe('runChecker calls a checker that is occlusion-aware, and does not call one that is not', () => {
  const flagged = (): NormalisedFrame[] => [withHandFlags({ mode: 'hand', t: 0, confidence: 0.9, hands: { right: Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })) } }, { right: 'held' })];

  it('an unaware checker is not called for a window with a flagged hand', () => {
    let calls = 0;
    const checker: Checker<null> = { check: () => (calls++, { status: 'correct' }) };
    expect(runChecker('unaware', checker, flagged(), null)).toEqual({ status: 'uncertain' });
    expect(calls).toBe(0);
  });

  it('an aware checker is called with the flagged frames, and its result is validated and returned', () => {
    const seen: NormalisedFrame[][] = [];
    const checker: Checker<null> = { occlusionAware: true, check: (frames) => (seen.push([...frames]), { status: 'uncertain', unseen: [{ feature: 'handshape', bodyPart: 'right hand' }] }) };
    expect(runChecker('aware', checker, flagged(), null)).toEqual({ status: 'uncertain', unseen: [{ feature: 'handshape', bodyPart: 'right hand' }] });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toHaveLength(1);
    const bad: Checker<null> = { occlusionAware: true, check: () => ({ status: 'correct', unseen: [] }) as unknown as CheckResult };
    expect(runChecker('aware-bad', bad, flagged(), null)).toEqual({ status: 'uncertain' }); // an invalid result is still uncertain
  });

  it('strokes and transcripts are not affected by the frame guard', () => {
    const strokes: Checker<null, 'stroke'> = { check: () => ({ status: 'correct' }) };
    expect(runChecker('s', strokes, { strokes: [] }, null)).toEqual({ status: 'correct' });
    const words: Checker<null, 'transcript'> = { check: () => ({ status: 'correct' }) };
    expect(runChecker('t', words, { text: 'x', language: 'en-IN', source: 'typed', timestamp: 0 }, null)).toEqual({ status: 'correct' });
  });
});

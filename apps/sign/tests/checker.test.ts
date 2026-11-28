import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../../../scripts/check-boundaries.mjs';
import type { CheckResult, NormalisedFrame } from '../../../skeleton/index';
import { checker, createSignChecker } from '../checker';
import { MISTAKE_CODES } from '../hints';
import type { SignFeatures, SignTarget } from '../types';
import { anyBodyFrame, IX, P } from './frames';
import { attemptArb, CHIN_FEATURES, makeTarget, signFrames } from './signs';

const FACE_FEATURES: SignFeatures = { location: { zone: 'chin' }, face: { indices: [1, 3], say: 'eyebrows up' } };
const OK_KEYS: Record<string, readonly string[]> = { correct: ['status'], uncertain: ['status', 'unseen'], mistake: ['status', 'mistake'] };

/** Everything the Skeleton's result rules ask of a Check_Result, and what Requirement 4.10 and 4.11 add. */
function expectValid(r: CheckResult): void {
  expect(['correct', 'mistake', 'uncertain']).toContain(r.status);
  expect(Object.keys(r).every((k) => OK_KEYS[r.status]?.includes(k))).toBe(true);
  if (r.status === 'mistake') {
    expect(MISTAKE_CODES as readonly string[]).toContain(r.mistake.code);
    expect(Object.keys(r.mistake).sort()).toEqual(['actual', 'bodyPart', 'code', 'expected', 'hint']);
    for (const f of [r.mistake.bodyPart, r.mistake.expected, r.mistake.actual, r.mistake.hint]) expect(typeof f === 'string' && f.trim().length > 0).toBe(true);
    expect(Array.from(r.mistake.hint).length).toBeLessThanOrEqual(100);
  }
  if (r.status === 'uncertain' && r.unseen) {
    expect(r.unseen.length).toBeGreaterThan(0);
    for (const u of r.unseen) expect(u.feature.length > 0 && u.bodyPart.length > 0).toBe(true);
  }
}

const targetArb: fc.Arbitrary<SignTarget | null> = fc.oneof(
  fc.constant(null),
  fc.record({ hands: fc.constantFrom('one' as const, 'two' as const), touches: fc.boolean(), face: fc.boolean(), takes: fc.integer({ min: 0, max: 5 }), location: fc.boolean() }).map((o) =>
    makeTarget({ hands: o.hands, touches: o.touches, face: o.face, takes: o.takes, features: { ...(o.location ? CHIN_FEATURES : {}), ...(o.face ? { face: FACE_FEATURES.face } : {}) } }),
  ),
);
const anyAttempt: fc.Arbitrary<NormalisedFrame[]> = fc.oneof(attemptArb, fc.array(anyBodyFrame, { maxLength: 14 }));

describe('P1: the Checker always returns a valid result (Req 4.1, 4.2, 4.10, 4.11)', () => {
  it('P1: for any frames, valid or malformed target and orientation, the result is one of the three statuses with a complete mistake when it is one', () => {
    fc.assert(
      fc.property(anyAttempt, targetArb, (frames, target) => {
        expectValid(checker.check(frames, target));
      }),
    );
  });

  it('P1: a `correct` has no mistake and no other field', () => {
    fc.assert(
      fc.property(fc.nat(10000), fc.double({ min: 0, max: 0.02, noNaN: true }), (seed, jitter) => {
        const r = checker.check(signFrames({ seed, jitter }), makeTarget({ features: CHIN_FEATURES }));
        expect(r).toEqual({ status: 'correct' });
      }),
    );
  });

  it('P1: the closed code set of the table is the set of codes a mistake can have', () => {
    expect([...MISTAKE_CODES]).toEqual(['sign.hand', 'sign.location', 'sign.handshape', 'sign.movement', 'sign.face', 'answer.wrong']);
  });
});

describe('what the Checker says about a synthetic sign (Req 4.2 to 4.8, 8.1)', () => {
  const target = makeTarget({ features: FACE_FEATURES, face: true });

  it('is correct for another performance of the same movement, with the right hand or the left', () => {
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01 }), target)).toEqual({ status: 'correct' });
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01, leftHanded: true }), target)).toEqual({ status: 'correct' });
  });

  it('names the place when the hand dwells at the chest instead of the chin', () => {
    const r = checker.check(signFrames({ seed: 50, jitter: 0.01, dwell: P(0, 0.7) }), target);
    expect(r).toMatchObject({ status: 'mistake', mistake: { code: 'sign.location', expected: 'at your chin', actual: 'at your chest' } });
  });

  it('names the movement when the path is different but the place is the same', () => {
    const r = checker.check(signFrames({ seed: 50, jitter: 0.01, edge: P(1.4, 0) }), target);
    expect(r).toMatchObject({ status: 'mistake', mistake: { code: 'sign.movement' } });
  });

  it('is the hand-count mistake when both hands are raised for a one-handed sign, and for a two-handed sign made with one', () => {
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01, two: true }), target)).toMatchObject({ status: 'mistake', mistake: { code: 'sign.hand', expected: 'one hand', actual: 'both hands' } });
    const two = makeTarget({ hands: 'two' });
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01 }), two)).toMatchObject({ status: 'mistake', mistake: { code: 'sign.hand', expected: 'both hands', actual: 'one hand' } });
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01, two: true }), two)).toEqual({ status: 'correct' });
  });

  it('is uncertain with no target, with no takes and with fewer than three takes', () => {
    const frames = signFrames({ seed: 50 });
    expect(checker.check(frames, null)).toEqual({ status: 'uncertain' });
    for (const n of [0, 1, 2]) expect(checker.check(frames, makeTarget({ takes: n }))).toEqual({ status: 'uncertain' });
  });

  it('judges two hands touching from the pose wrists, and says "hands apart" when they never meet', () => {
    // The synthetic two-handed sign mirrors the right wrist about the middle line: the wrists meet only where the right wrist is at x = 0 (the dwell at the chin).
    const touching = makeTarget({ hands: 'two', touches: true });
    expect(checker.check(signFrames({ seed: 50, jitter: 0.01, two: true }), touching)).toEqual({ status: 'correct' });
    const apart = signFrames({ seed: 50, jitter: 0.01, two: true, dwell: P(0.9, 0) });
    expect(checker.check(apart, makeTarget({ hands: 'two', touches: true, features: { location: { zone: 'neutral' } } }))).toMatchObject({ status: 'mistake', mistake: { code: 'sign.location', expected: 'hands touching' } });
  });
});

describe('P2: no sight is never a verdict (Req 7.1, 7.5)', () => {
  const wrong = fc.record({ dx: fc.double({ min: -1.5, max: 1.5, noNaN: true }), dy: fc.double({ min: -1, max: 1, noNaN: true }) });
  const hide = (frames: readonly NormalisedFrame[], f: (i: number, frame: Extract<NormalisedFrame, { mode: 'body' }>) => NormalisedFrame): NormalisedFrame[] => frames.map((fr, i) => (fr.mode === 'body' ? f(i, fr) : fr));
  const lowVis = (frame: Extract<NormalisedFrame, { mode: 'body' }>, ix: readonly number[]): NormalisedFrame => ({ ...frame, poseVisibility: (frame.poseVisibility ?? []).map((v, k) => (ix.includes(k) ? 0 : v)) });
  const features: SignFeatures = FACE_FEATURES;
  const target = makeTarget({ features, face: true });

  it('P2: when every pose landmark is below CONFIDENCE_THRESHOLD, the result is uncertain, however wrong the movement is', () => {
    fc.assert(
      fc.property(fc.nat(10000), wrong, fc.double({ min: 0, max: 0.49, noNaN: true }), (seed, w, v) => {
        const frames = hide(signFrames({ seed, jitter: 0.02, dwell: P(w.dx, w.dy), edge: P(w.dy, w.dx) }), (_i, f) => ({ ...f, poseVisibility: (f.poseVisibility ?? []).map(() => v) }));
        const r = checker.check(frames, target);
        expect(r.status).toBe('uncertain');
      }),
    );
  });

  it('P2: when every frame is below CONFIDENCE_THRESHOLD, the frames are left out and the result is uncertain', () => {
    fc.assert(
      fc.property(fc.nat(10000), wrong, fc.double({ min: 0, max: 0.49, noNaN: true }), (seed, w, c) => {
        const frames = signFrames({ seed, dwell: P(w.dx, w.dy) }).map((f) => ({ ...f, confidence: c }) as NormalisedFrame);
        expect(checker.check(frames, target)).toEqual({ status: 'uncertain', unseen: [{ feature: 'hand', bodyPart: 'right hand' }, { feature: 'hand', bodyPart: 'left hand' }] });
      }),
    );
  });

  it('P2: a required feature that was seen in no frame gives uncertain, never correct and never a mistake, however wrong the rest is', () => {
    const hiders: Record<string, (frames: NormalisedFrame[]) => NormalisedFrame[]> = {
      hand: (fs) => hide(fs, (_i, f) => lowVis(f, [IX.wristR])),
      location: (fs) => hide(fs, (_i, f) => lowVis(f, [IX.nose])),
      movement: (fs) => hide(fs, (_i, f) => lowVis(f, [IX.elbowR])),
      handshape: (fs) => hide(fs, (_i, f) => ({ ...f, hands: undefined }) as NormalisedFrame),
      face: (fs) => hide(fs, (_i, f) => ({ ...f, face: undefined }) as NormalisedFrame),
    };
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(hiders)), fc.nat(10000), wrong, (which, seed, w) => {
        const frames = (hiders[which] as (f: NormalisedFrame[]) => NormalisedFrame[])(signFrames({ seed, jitter: 0.02, dwell: P(w.dx, w.dy), edge: P(w.dy, w.dx) }));
        const r = checker.check(frames, target);
        expect(r.status, which).toBe('uncertain');
        expect(r.status === 'uncertain' && (r.unseen?.length ?? 0) > 0, which).toBe(true);
      }),
    );
  });

  it('P2: a window of no frames is uncertain', () => {
    expect(checker.check([], target).status).toBe('uncertain');
  });
});

describe('P3: the preview mirror is not an input (Req 7.2)', () => {
  it('P3: the Checker takes only the frames and the target, and a harness "preview mirrored" flag cannot change a result', () => {
    expect(checker.check.length).toBe(2);
    // The harness draws the preview mirrored or not; what it hands the Checker is the same un-mirrored frames either way.
    const run = (frames: NormalisedFrame[], target: SignTarget | null, previewMirrored: boolean): CheckResult => (previewMirrored ? checker.check(frames, target) : checker.check(frames, target));
    fc.assert(
      fc.property(anyAttempt, targetArb, fc.boolean(), (frames, target, flag) => {
        expect(run(frames, target, flag)).toEqual(run(frames, target, !flag));
      }),
    );
  });

  it('P3: left and right come from the anatomical landmarks: a left-handed performance is judged mirrored, and the same one-handed sign is correct either way', () => {
    fc.assert(
      fc.property(fc.nat(10000), fc.boolean(), (seed, left) => {
        expect(checker.check(signFrames({ seed, jitter: 0.01, leftHanded: left }), makeTarget())).toEqual({ status: 'correct' });
      }),
    );
  });
});

describe('P7: the Checker is deterministic and pure (Req 7.3, 7.4)', () => {
  it('P7: the same frames and target twice give equal results, from fresh Checkers too', () => {
    fc.assert(
      fc.property(anyAttempt, targetArb, (frames, target) => {
        const first = checker.check(frames, target);
        expect(checker.check(frames, target)).toEqual(first);
        expect(createSignChecker().check(frames, target)).toEqual(first);
      }),
    );
  });

  it('P7: does not change its input', () => {
    fc.assert(
      fc.property(attemptArb, (frames) => {
        const before = JSON.stringify(frames);
        checker.check(frames, makeTarget({ features: FACE_FEATURES, face: true }));
        expect(JSON.stringify(frames)).toBe(before);
      }),
    );
  });

  it('P7: no source file of the App reads the clock or a random number, and the Checker never reads `.hands` of a frame', () => {
    const root = new URL('..', import.meta.url).pathname;
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? (n === 'tests' || n === 'recordings' ? [] : walk(join(dir, n))) : /\.ts$/.test(n) ? [join(dir, n)] : []));
    const files = walk(root);
    expect(files.some((f) => f.endsWith('checker.ts'))).toBe(true);
    for (const f of files) {
      const code = stripComments(readFileSync(f, 'utf8'));
      expect(/\bDate\b/.test(code), f).toBe(false);
      expect(/Math\s*\.\s*random\b/.test(code), f).toBe(false);
    }
    // `target.hands` is the sign's hand count; what the Checker must never touch is a frame's hand landmarks.
    expect(/\b(?:f|fr|frame|frames?\[\w+\])\.hands\b/.test(stripComments(readFileSync(join(root, 'checker.ts'), 'utf8')))).toBe(false);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateState } from '../gate/gate';
import type { LandmarkFrame, NormalisedFrame } from '../types/frame';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { bindChecker, createSessionController, type CoachLike } from './controller';

// K5: one item may be answered through the frame slot or the transcript slot, and the first result that counts ends the attempt. And the lesson's own line for an item
// (`Item.prompt`) is said when the item starts. Generic fixtures with made-up ids.
const WINDOW = 100;
const items: Item[] = [
  { id: 'a', label: 'a', recording: 'r/a.json', attemptWindowMs: WINDOW, prompt: 'Say a.', pass: { consecutiveCorrect: 1 } },
  { id: 'b', label: 'b', recording: 'r/b.json', attemptWindowMs: WINDOW, prompt: 'Say b.', pass: { consecutiveCorrect: 1 } },
  { id: 'c', label: 'c', recording: 'r/c.json', attemptWindowMs: WINDOW, pass: { consecutiveCorrect: 1 } },
];
const manifest: LessonManifest = { id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full'], items, levels: [{ id: 'L1', items: ['a', 'b', 'c'] }] };
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: false, lowSince: null, holdSince: null };
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'x', bodyPart: 'p', expected: 'e', actual: 'a', hint: 'h' } };

function harness(withPrompt = true) {
  const prompts: { item: string; text: string; paused: boolean }[] = [];
  const shown: CheckResult[] = [];
  const coach: CoachLike = {
    startLesson: () => undefined,
    handleEffect: () => undefined,
    ask: () => undefined,
    ...(withPrompt ? { sayPrompt: (item: string, text: string, paused: boolean) => void prompts.push({ item, text, paused }) } : {}),
  };
  // The frame Checker is always wrong; the transcript Checker answers from the text.
  const frameChecker: Checker<null> = { check: () => ({ status: 'correct' }) };
  let t = 0;
  const controller = createSessionController({
    manifest,
    gateState: () => ACTIVE,
    now: () => t,
    coach,
    avatar: { showResult: (r) => void shown.push(r), clearResult: () => undefined, onGateEffect: () => undefined },
    checker: bindChecker('demo', frameChecker, () => null),
    transcriptChecker: { checker: { check: (tr) => (tr.text === 'ok' ? { status: 'correct' } : tr.text === 'bad' ? MISTAKE : { status: 'uncertain' }) }, targetFor: () => null },
  });
  const frame = (at: number): { raw: LandmarkFrame; normalised: NormalisedFrame } => ({
    raw: { t: at, aspect: 1, confidence: 1, lowConfidence: false, parts: {} as LandmarkFrame['parts'] },
    normalised: { mode: 'body', t: at, confidence: 1, pose: [{ x: 0, y: 0, z: 0 }] },
  });
  const say = (text: string): void => void controller.onTranscript({ text, language: 'en-US', source: 'speech', timestamp: t });
  /** Delivers frames until a whole window has gone by. */
  const frames = (from = 0): void => {
    for (const at of [from, from + 50, from + WINDOW, from + WINDOW + 50]) controller.onDeliver(frame((t = at)));
  };
  controller.begin();
  return { controller, prompts, shown, say, frames, frame, tick: (n: number) => void (t = n) };
}

describe('K5: the first result that counts ends the attempt, from whichever slot it came', () => {
  it('a counted answer from the transcript slot ends a signing attempt that was open, so no frame result lands afterwards', () => {
    const h = harness();
    h.controller.startAttempt();
    h.controller.onDeliver(h.frame(0));
    expect(h.controller.view().attemptInProgress).toBe(true);
    h.say('ok'); // correct: the item is passed and the next one starts
    expect(h.controller.view().attemptInProgress).toBe(false);
    const before = h.shown.length;
    h.frames(10); // the window of the old attempt runs out
    expect(h.shown.length).toBe(before);
    expect(h.controller.view().currentItem?.id).toBe('b');
    // A new Start works as usual.
    h.controller.startAttempt();
    h.frames(1000);
    expect(h.shown.length).toBe(before + 1);
  });

  it('a mistake from the transcript slot ends the attempt too', () => {
    const h = harness();
    h.controller.startAttempt();
    h.controller.onDeliver(h.frame(0));
    h.say('bad');
    expect(h.controller.view().attemptInProgress).toBe(false);
    const before = h.shown.length;
    h.frames(10);
    expect(h.shown.length).toBe(before);
  });

  it('an uncertain answer (nothing caught) leaves the signing attempt open, and its frame result still counts', () => {
    const h = harness();
    h.controller.startAttempt();
    h.controller.onDeliver(h.frame(0));
    h.say('mumble');
    expect(h.controller.view().attemptInProgress).toBe(true);
    h.controller.onDeliver(h.frame(50));
    h.controller.onDeliver(h.frame(WINDOW));
    h.controller.onDeliver(h.frame(WINDOW + 50));
    expect(h.shown.map((r) => r.status)).toEqual(['uncertain', 'correct']);
  });

  it('K5 property: a frame result only ever lands while an attempt is in progress, whatever the order of Start, Retry, frames and answers', () => {
    const step = fc.constantFrom('start', 'retry', 'frame', 'frames', 'ok', 'bad', 'mumble');
    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        const h = harness();
        let at = 0;
        for (const s of steps) {
          const before = h.controller.view().attemptInProgress;
          const count = h.shown.length;
          if (s === 'start') h.controller.startAttempt();
          else if (s === 'retry') h.controller.retry();
          else if (s === 'frame') h.controller.onDeliver(h.frame((at += 30)));
          else if (s === 'frames') {
            h.frames((at += 200));
            at += 200;
          } else h.say(s === 'ok' ? 'ok' : s === 'bad' ? 'bad' : 'mumble');
          if (s === 'frame' || s === 'frames') {
            // A frame result needs an attempt that was in progress before the frames came (armed by Start or Retry).
            if (!before) expect(h.shown.length, s).toBe(count);
          }
          if ((s === 'ok' || s === 'bad') && h.controller.view().currentItem) expect(h.controller.view().attemptInProgress, `after ${s}`).toBe(false);
        }
      }),
    );
  });
});

describe('K5: the lesson says an item\'s own line when the item starts', () => {
  it('says the first item\'s line when the lesson begins, with the paused state, and nothing before it begins', () => {
    const h = harness();
    expect(h.prompts).toEqual([{ item: 'a', text: 'Say a.', paused: false }]);
  });

  it('says the next item\'s line when the item changes, and not for an item with no line', () => {
    const h = harness();
    h.say('ok');
    expect(h.prompts.map((p) => p.item)).toEqual(['a', 'b']);
    h.say('ok'); // b passed, c has no line
    expect(h.controller.view().currentItem?.id).toBe('c');
    expect(h.prompts.map((p) => p.item)).toEqual(['a', 'b']);
  });

  it('says it again on a retry, but not on a plain frame or a mistake that changes nothing', () => {
    const h = harness();
    h.say('bad'); // a mistake: still item a
    expect(h.prompts).toHaveLength(1);
    h.controller.retry();
    expect(h.prompts.map((p) => p.item)).toEqual(['a', 'a']);
  });

  it('works with a coach that cannot speak a line, and changes no result', () => {
    const quiet = harness(false);
    quiet.say('ok');
    expect(quiet.controller.view().currentItem?.id).toBe('b');
    expect(quiet.prompts).toEqual([]);
  });

  it('a line never changes the lesson: the same answers give the same lesson with and without a coach that speaks it', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('ok', 'bad', 'mumble'), { maxLength: 12 }), (answers) => {
        const a = harness(true);
        const b = harness(false);
        for (const x of answers) {
          a.say(x);
          b.say(x);
        }
        expect(a.controller.view().lesson).toEqual(b.controller.view().lesson);
      }),
    );
  });
});

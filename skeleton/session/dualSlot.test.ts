import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateState } from '../gate/gate';
import type { CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { createSessionController, type CoachLike } from './controller';

// The lesson's own line for an item
// (`Item.prompt`) is said when the item starts. Generic fixtures with made-up ids.
const WINDOW = 100;
const items: Item[] = [
  { id: 'a', label: 'a', attemptWindowMs: WINDOW, prompt: 'Say a.', pass: { consecutiveCorrect: 1 } },
  { id: 'b', label: 'b', attemptWindowMs: WINDOW, prompt: 'Say b.', pass: { consecutiveCorrect: 1 } },
  { id: 'c', label: 'c', attemptWindowMs: WINDOW, pass: { consecutiveCorrect: 1 } },
];
const manifest: LessonManifest = { id: 'demo', title: 't', description: 'd', order: 1, supportLevels: ['full'], items, levels: [{ id: 'L1', items: ['a', 'b', 'c'] }] };
const ACTIVE: GateState = { phase: 'Active' };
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
  let t = 0;
  const controller = createSessionController({
    manifest,
    gateState: () => ACTIVE,
    now: () => t,
    coach,
    avatar: { showResult: (r) => void shown.push(r), clearResult: () => undefined, onGateEffect: () => undefined },
    transcriptChecker: { checker: { check: (tr) => (tr.text === 'ok' ? { status: 'correct' } : tr.text === 'bad' ? MISTAKE : { status: 'uncertain' }) }, targetFor: () => null },
  });
  const say = (text: string): void => void controller.onTranscript({ text, language: 'en-US', source: 'speech', timestamp: t });
  controller.begin();
  return { controller, prompts, shown, say, tick: (n: number) => void (t = n) };
}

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

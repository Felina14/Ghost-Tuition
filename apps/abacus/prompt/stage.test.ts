// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BANISH_MS } from '../board/constants';
import type { ResultStatus } from './model';
import { createPromptStage } from './stage';

/** A fake clock: callbacks run only when the test moves time. */
function setup(reduced = false) {
  let now = 0;
  const timers: Array<{ at: number; cb: () => void; live: boolean }> = [];
  const banished: number[] = [];
  const stage = createPromptStage({
    doc: document,
    reducedMotion: () => reduced,
    after: (cb, ms) => {
      const t = { at: now + ms, cb, live: true };
      timers.push(t);
      return () => void (t.live = false);
    },
    onBanished: () => void banished.push(now),
  });
  document.body.append(stage.element);
  const advance = (ms: number): void => {
    now += ms;
    for (const t of [...timers]) if (t.live && t.at <= now) { t.live = false; t.cb(); }
  };
  const tokens = (): string[] => [...stage.element.querySelectorAll('.bones-prompt-token')].map((e) => e.getAttribute('aria-label') ?? '');
  const banishing = (): number => stage.element.querySelectorAll('.bones-prompt-token--banishing').length;
  const result = (): HTMLElement => stage.element.querySelector('.bones-prompt-result') as HTMLElement;
  return { stage, advance, tokens, banishing, result, banished, timers: () => timers.filter((t) => t.live).length };
}

describe('the prompt stage: a token per Item (Req 15.1, 15.3, 15.4, 15.6)', () => {
  it('shows a ghost with the text, once, and not again when the same prompt is shown again', () => {
    const t = setup();
    t.stage.sync({ text: '12 + 13' }, 'i1');
    expect(t.tokens()).toEqual(['12 + 13']);
    t.stage.sync({ text: '12 + 13' }, 'i1');
    t.stage.sync({ text: '12 + 13' }, 'i1');
    expect(t.tokens()).toEqual(['12 + 13']);
    expect(t.result().hidden).toBe(true);
  });

  it('keeps the ghost after a mistake or an uncertain result', () => {
    const t = setup();
    t.stage.sync({ text: 'Show 7' }, 'i1');
    for (const status of ['mistake', 'uncertain', 'mistake'] as const) t.stage.onResult('i1', status);
    expect(t.tokens()).toEqual(['Show 7']);
    expect(t.banishing()).toBe(0);
    expect(t.banished).toEqual([]);
  });

  it('banishes a solved ghost: it fades with the glow, the check and "Banished!" show and are announced once, then it is removed', () => {
    const t = setup();
    t.stage.sync({ text: 'Show 7' }, 'i1');
    t.stage.onResult('i1', 'correct');
    expect(t.banishing()).toBe(1);
    expect(t.stage.element.querySelector('.bones-prompt-token--solved')).not.toBeNull();
    expect(t.result().hidden).toBe(false);
    expect(t.result().textContent).toBe('Banished!');
    expect(t.banished).toHaveLength(1);
    t.stage.onResult('i1', 'correct'); // a second correct result changes nothing
    expect(t.banished).toHaveLength(1);
    t.advance(BANISH_MS - 1);
    expect(t.tokens()).toEqual(['Show 7']);
    t.advance(1);
    expect(t.tokens()).toEqual([]);
    // The words and the check stay, also when the next Problem arrives, until the learner's next attempt at it.
    expect(t.result().hidden).toBe(false);
    t.stage.sync({ text: 'Show 8' }, 'i2');
    expect(t.tokens()).toEqual(['Show 8']);
    expect(t.result().hidden).toBe(false);
    t.stage.onResult('i2', 'mistake');
    expect(t.result().hidden).toBe(true);
  });

  it('lets the old ghost finish while the next one floats in', () => {
    const t = setup();
    t.stage.sync({ text: 'a' }, 'i1');
    t.stage.onResult('i1', 'correct');
    t.stage.sync({ text: 'b' }, 'i2');
    expect(t.tokens()).toEqual(['a', 'b']);
    expect(t.banishing()).toBe(1);
    t.advance(BANISH_MS);
    expect(t.tokens()).toEqual(['b']);
    // A result for the old Item no longer finds a pending ghost.
    t.stage.onResult('i1', 'correct');
    expect(t.tokens()).toEqual(['b']);
  });

  it('fades a skipped ghost with no glow, no check and no words', () => {
    const t = setup();
    t.stage.sync({ text: 'Show 7' }, 'i1');
    t.stage.onAbandon('i1');
    expect(t.banishing()).toBe(1);
    expect(t.stage.element.querySelector('.bones-prompt-token--solved')).toBeNull();
    expect(t.result().hidden).toBe(true);
    expect(t.banished).toEqual([]);
    t.advance(BANISH_MS);
    expect(t.tokens()).toEqual([]);
    expect(t.result().hidden).toBe(true);
  });

  it('fades a ghost that is still pending when the Item changes, as a skip', () => {
    const t = setup();
    t.stage.sync({ text: 'a' }, 'i1');
    t.stage.sync({ text: 'b' }, 'i2');
    expect(t.tokens()).toEqual(['a', 'b']);
    expect(t.stage.element.querySelector('.bones-prompt-token--solved')).toBeNull();
    expect(t.banished).toEqual([]);
    t.advance(BANISH_MS);
    expect(t.tokens()).toEqual(['b']);
  });

  it('brings a new ghost when the text changes for the same Item', () => {
    const t = setup();
    t.stage.sync({ text: 'a' }, 'i1');
    t.stage.sync({ text: 'a again' }, 'i1');
    t.advance(BANISH_MS);
    expect(t.tokens()).toEqual(['a again']);
  });

  it('draws nothing for a missing prompt or no Item, and changes nothing', () => {
    const t = setup();
    t.stage.sync(null, 'i1');
    t.stage.sync({ text: 'a' }, null);
    expect(t.tokens()).toEqual([]);
    t.stage.sync({ text: 'a' }, 'i1');
    t.stage.sync(null, 'i2');
    t.stage.sync({ text: 'b' }, null);
    expect(t.tokens()).toEqual(['a']);
  });

  it('under reduced motion removes a solved ghost at once and leaves the check and the words, with no timer', () => {
    const t = setup(true);
    t.stage.sync({ text: 'Show 7' }, 'i1');
    expect(t.stage.element.querySelector('svg')?.classList.contains('bones-bob')).toBe(false);
    t.stage.onResult('i1', 'correct');
    expect(t.tokens()).toEqual([]);
    expect(t.result().hidden).toBe(false);
    expect(t.result().textContent).toBe('Banished!');
    expect(t.banished).toHaveLength(1);
    expect(t.timers()).toBe(0);
  });

  it('under reduced motion removes a skipped ghost at once and shows nothing', () => {
    const t = setup(true);
    t.stage.sync({ text: 'x' }, 'i1');
    t.stage.onAbandon('i1');
    expect(t.tokens()).toEqual([]);
    expect(t.result().hidden).toBe(true);
  });

  it('is removed with all its timers when destroyed', () => {
    const t = setup();
    t.stage.sync({ text: 'x' }, 'i1');
    t.stage.onResult('i1', 'correct');
    expect(t.timers()).toBe(1);
    t.stage.destroy();
    expect(t.timers()).toBe(0);
    expect(document.body.contains(t.stage.element)).toBe(false);
  });
});

describe('A-prompt: the stage over random sequences (Req 15.3, 15.6, 18.7)', () => {
  type Op = { kind: 'show'; item: number; text: string } | { kind: 'result'; item: number; status: ResultStatus } | { kind: 'skip'; item: number } | { kind: 'wait'; ms: number };
  const arbOp: fc.Arbitrary<Op> = fc.oneof(
    fc.record({ kind: fc.constant('show' as const), item: fc.integer({ min: 0, max: 3 }), text: fc.constantFrom('a', 'b', 'c') }),
    fc.record({ kind: fc.constant('result' as const), item: fc.integer({ min: 0, max: 3 }), status: fc.constantFrom<ResultStatus>('correct', 'mistake', 'uncertain') }),
    fc.record({ kind: fc.constant('skip' as const), item: fc.integer({ min: 0, max: 3 }) }),
    fc.record({ kind: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 2000 }) }),
  );

  it('announces "Banished!" only after a correct result, never more than once per Problem, and shows the success effect only after one', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 40 }), fc.boolean(), (ops, reduced) => {
        const t = setup(reduced);
        // A Problem is one shown token, not one item id: the lesson can show the same item again (for example to pass with two correct in a row), and each
        // showing is banished once. The model mirrors the one pending token: showing the same item and text again keeps it, anything else replaces it.
        let pending: { item: number; text: string } | null = null;
        let solvedProblems = 0;
        for (const op of ops) {
          if (op.kind === 'show') {
            if (pending === null || pending.item !== op.item || pending.text !== op.text) pending = { item: op.item, text: op.text };
            t.stage.sync({ text: op.text }, `i${op.item}`);
          } else if (op.kind === 'result') {
            if (op.status === 'correct' && pending !== null && pending.item === op.item) {
              solvedProblems++;
              pending = null;
            }
            t.stage.onResult(`i${op.item}`, op.status);
          } else if (op.kind === 'skip') {
            if (pending !== null && pending.item === op.item) pending = null;
            t.stage.onAbandon(`i${op.item}`);
          } else t.advance(op.ms);
          // At every moment, any success effect on the page comes from a correct result that was given.
          if (t.stage.element.querySelector('.bones-prompt-token--solved') || !t.result().hidden) expect(t.banished.length).toBeGreaterThan(0);
          // Exactly one "Banished!" per solved Problem: never more, and never a correct result on the shown Problem that is not announced.
          expect(t.banished.length).toBe(solvedProblems);
          expect(t.stage.element.querySelectorAll('.bones-prompt-token--solved').length).toBeLessThanOrEqual(t.banished.length);
        }
      }),
    );
  });

  it('never leaves a ghost banishing without a timer under motion, and never leaves one at all under reduced motion', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 40 }), fc.boolean(), (ops, reduced) => {
        const t = setup(reduced);
        for (const op of ops) {
          if (op.kind === 'show') t.stage.sync({ text: op.text }, `i${op.item}`);
          else if (op.kind === 'result') t.stage.onResult(`i${op.item}`, op.status);
          else if (op.kind === 'skip') t.stage.onAbandon(`i${op.item}`);
          else t.advance(op.ms);
          if (reduced) expect(t.banishing()).toBe(0);
          else expect(t.timers()).toBe(t.banishing());
        }
        t.advance(BANISH_MS);
        expect(t.banishing()).toBe(0);
      }),
    );
  });

  it('shows at most one ghost that is not leaving, and the same sequence gives the same page', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 40 }), (ops) => {
        const run = (): string => {
          const t = setup(false);
          for (const op of ops) {
            if (op.kind === 'show') t.stage.sync({ text: op.text }, `i${op.item}`);
            else if (op.kind === 'result') t.stage.onResult(`i${op.item}`, op.status);
            else if (op.kind === 'skip') t.stage.onAbandon(`i${op.item}`);
            else t.advance(op.ms);
            expect(t.stage.element.querySelectorAll('.bones-prompt-token:not(.bones-prompt-token--banishing)').length).toBeLessThanOrEqual(1);
          }
          return t.stage.element.innerHTML;
        };
        expect(run()).toBe(run());
      }),
    );
  });
});

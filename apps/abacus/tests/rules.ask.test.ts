// Rule wiring of asked sums (abacus-solver task 6.2, Req 6.1 to 6.8, 6.13). numRuns comes from the global fast-check setup (100).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, Item, JsonObject } from '../../../skeleton/index';
import { resolveAsk } from '../ask';
import { noticeFor, onAppEvent } from '../rules';
import { stateOf, valueOf } from '../soroban';
import { solve } from '../solver';
import { solverBoards } from '../sumJudge';
import type { BeadState, Operator, Sum } from '../types';

const quiet = () => undefined;
const judge = (e: AppEvent, item: Item | null) => onAppEvent(e, item, quiet);
const json = (s: BeadState): JsonObject[] => s.map((r) => ({ upper: r.upper, lower: r.lower }));
const end = (beads: BeadState, trail: readonly BeadState[] | undefined): AppEvent => ({
  type: 'attempt-end-input',
  payload: { value: valueOf(beads), state: json(beads), ...(trail !== undefined ? { trail: trail.map(json) } : {}), how: 'enter' },
});
const askItem = (sum: Sum): Item => {
  const r = resolveAsk({ text: `${sum.start} ${sum.operator} ${sum.operand}`, source: 'typed', explicit: true });
  if (r.kind !== 'item') throw new Error('not an item');
  return r.item;
};

describe('onAppEvent for an asked sum', () => {
  const sum: Sum = { start: 47, operator: '+', operand: 38 };
  const item = askItem(sum);

  it('is correct for the right value by the solver path, with no method note', () => {
    const e = end(stateOf(85), solverBoards(sum));
    expect(judge(e, item)).toEqual({ status: 'correct' });
    expect(noticeFor(e, item)).toBeNull();
  });

  it('is correct for the right value by a different path, and the note names the methods', () => {
    const e = end(stateOf(85), [stateOf(52), stateOf(85)]);
    expect(judge(e, item)).toEqual({ status: 'correct' });
    expect(noticeFor(e, item)).toBe('Correct - we are practising the five-complement and ten-complement method');
    // No trail at all is also a different path, still correct.
    expect(judge(end(stateOf(85), undefined), item)).toEqual({ status: 'correct' });
  });

  it('is a mistake for a wrong value, naming the first differing rod, with its label as the body part', () => {
    const r = judge(end(stateOf(75), []), item);
    expect(r).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-value', bodyPart: 'Rod 1: tens', expected: '8', actual: '7', hint: 'Your tens rod shows 7, I expected 8. Try again, or reset to the start.' },
    });
    expect(noticeFor(end(stateOf(75), []), item)).toBeNull();
  });

  it('is uncertain for a board it cannot read, and never a mistake', () => {
    const bad: AppEvent = { type: 'attempt-end-input', payload: { value: 85, state: [{ upper: 2, lower: 0 }], how: 'enter' } };
    expect(judge(bad, item)).toEqual({ status: 'uncertain' });
    expect(judge({ type: 'attempt-end-input', payload: {} }, item)).toEqual({ status: 'uncertain' });
  });

  it('leaves technique mistakes and other events as they were', () => {
    const wrongFinger: AppEvent = { type: 'bead-moved', payload: { move: { rod: 0, bead: 'lower', direction: 'remove', count: 2, finger: 'thumb' }, state: [], value: 0 } };
    expect(judge(wrongFinger, item)).toMatchObject({ status: 'mistake', mistake: { code: 'wrong-finger-remove' } });
    expect(judge({ type: 'rods-reset', payload: {} }, item)).toBeNull();
    expect(noticeFor(wrongFinger, item)).toBeNull();
  });
});

describe('onAppEvent for every other item is unchanged', () => {
  const lessonItem: Item = { id: 'p', label: 'p', pass: { consecutiveCorrect: 2 }, target: { kind: 'add', operands: [11, 22], start: 11, answer: 33, rods: 2, tags: [] } };
  it('judges the value as before, even with a trail in the payload', () => {
    expect(judge({ type: 'attempt-end-input', payload: { value: 33, state: [], trail: [], how: 'enter' } }, lessonItem)).toEqual({ status: 'correct' });
    expect(judge({ type: 'attempt-end-input', payload: { value: 34, state: [], how: 'enter' } }, lessonItem)).toMatchObject({ status: 'mistake', mistake: { code: 'wrong-value', bodyPart: 'rods' } });
    expect(noticeFor({ type: 'attempt-end-input', payload: { value: 33, state: [], how: 'enter' } }, lessonItem)).toBeNull();
    expect(noticeFor({ type: 'attempt-end-input', payload: {} }, null)).toBeNull();
  });
  it('does not treat an `ask`-tagged item with two operands as an asked sum', () => {
    const odd: Item = { ...lessonItem, target: { kind: 'add', operands: [1, 2], start: 1, answer: 3, rods: 3, tags: ['ask'] } };
    expect(judge({ type: 'attempt-end-input', payload: { value: 3, state: [], how: 'enter' } }, odd)).toEqual({ status: 'correct' });
  });
});

describe('asked-sum rules, properties', () => {
  const sums: fc.Arbitrary<Sum> = fc.record({ start: fc.integer({ min: 0, max: 999 }), operator: fc.constantFrom<Operator>('+', '-'), operand: fc.integer({ min: 0, max: 999 }) }).filter((s) => solve(s).ok);

  it('is correct exactly when the value is the answer, whatever the trail, and deterministic', () => {
    fc.assert(
      fc.property(sums, fc.integer({ min: 0, max: 999 }), fc.array(fc.integer({ min: 0, max: 999 }).map(stateOf), { maxLength: 6 }), (sum, value, trail) => {
        const solved = solve(sum);
        if (!solved.ok) return;
        const e = end(stateOf(value), trail);
        const r = judge(e, askItem(sum));
        expect(judge(e, askItem(sum))).toEqual(r);
        expect(r?.status).toBe(value === solved.answer ? 'correct' : 'mistake');
        // A note appears only for a correct result.
        if (noticeFor(e, askItem(sum)) !== null) expect(r?.status).toBe('correct');
      }),
    );
  });
});

describe('the mistake names a rod the board can outline (task 8.3)', () => {
  it('uses exactly the label of that rod in the committed board, for every rod', async () => {
    const { interpreter } = await import('../interpreter');
    const sum: Sum = { start: 123, operator: '+', operand: 111 }; // answer 234
    const item = askItem(sum);
    for (const wrong of [134, 224, 233]) {
      const r = judge(end(stateOf(wrong), []), item);
      expect(r?.status).toBe('mistake');
      if (r?.status !== 'mistake') continue;
      const committed = interpreter.committed({ ...interpreter.initial(), beads: stateOf(wrong), rods: 3 }) as { board: { columns: readonly { label: string }[] } };
      // The Skeleton outlines the column whose label is exactly the mistake's body part.
      const at = committed.board.columns.findIndex((c) => c.label === r.mistake.bodyPart);
      expect(at, r.mistake.bodyPart).not.toBe(-1);
      // The highest rod that differs: hundreds for 134, tens for 224, ones for 233.
      expect(at).toBe(wrong === 134 ? 2 : wrong === 224 ? 1 : 0);
    }
  });
});

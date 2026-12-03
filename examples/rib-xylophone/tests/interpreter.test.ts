// The Interpreter of rib-xylophone: P112. It only records keys 1 to 8; the checker judges.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { InterpreterInput } from '../../../skeleton/index';
import { interpreter } from '../checker';
import { MAX_TUNE_NOTES } from '../constants';

type Step = { kind: 'key'; key: string; repeat: boolean } | { kind: 'context' } | { kind: 'other'; which: 'key-up' | 'tick' | 'attempt-end' };

const key = fc.oneof(fc.constantFrom('1', '2', '3', '4', '5', '6', '7', '8'), fc.constantFrom('0', '9', '10', 'a', 'Enter', 'Backspace', 'ArrowUp', '', ' ', 'constructor', '__proto__', 'toString', '١'), fc.string({ maxLength: 3 }));
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant('key' as const), key, repeat: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'context' as const }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('other' as const), which: fc.constantFrom('key-up' as const, 'tick' as const, 'attempt-end' as const) }) },
);

const toInput = (s: Step): InterpreterInput => {
  if (s.kind === 'context') return { kind: 'context', t: 0, itemId: 'tune-1', target: {}, supportLevel: 'all-lit', reason: 'start' };
  if (s.kind === 'other') return s.which === 'key-up' ? { kind: 'key-up', t: 0, key: '1' } : s.which === 'tick' ? { kind: 'tick', t: 0, dt: 0.1 } : { kind: 'attempt-end', t: 0 };
  return { kind: 'key', t: 0, key: s.key, ...(s.repeat ? { repeat: true as const } : {}) };
};

describe('P112: the Interpreter', () => {
  it('matches a plain reference model over any sequence of inputs', () => {
    fc.assert(fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
      let state = interpreter.initial();
      let model: number[] = [];
      for (const s of steps) {
        const out = interpreter.step(state, toInput(s));
        state = out.state;
        const accepted = s.kind === 'key' && !s.repeat && /^[1-8]$/.test(s.key) && model.length < MAX_TUNE_NOTES;
        if (s.kind === 'context') model = [];
        if (accepted) model = [...model, Number((s as { key: string }).key)];
        expect([...state.played]).toEqual(model);
        expect(out.events).toHaveLength(accepted ? 1 : 0);
        if (accepted) {
          expect(out.events[0]?.type).toBe('note');
          expect(out.events[0]?.payload).toEqual({ bar: model[model.length - 1], played: model });
        }
        expect(interpreter.committed(state)).toEqual({ played: model });
        expect(interpreter.inProgress(state)).toBe(model.length > 0);
        expect(state.played.length).toBeLessThanOrEqual(MAX_TUNE_NOTES);
      }
    }));
  });

  it('context and resetGesture clear the notes, and a repeat or another key changes nothing', () => {
    let s = interpreter.step(interpreter.initial(), { kind: 'key', t: 0, key: '3' }).state;
    expect(interpreter.step(s, { kind: 'key', t: 0, key: '4', repeat: true }).state).toBe(s);
    expect(interpreter.step(s, { kind: 'key', t: 0, key: 'Enter' }).events).toEqual([]);
    expect(interpreter.resetGesture(s)).toEqual({ played: [] });
    s = interpreter.step(s, { kind: 'context', t: 0, itemId: 'x', target: {}, supportLevel: 'none', reason: 'retry' }).state;
    expect(s).toEqual({ played: [] });
    expect(interpreter.eventTypes).toEqual(['note']);
  });

  it('does not mutate the state it is given', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 8 }), { maxLength: 8 }), fc.integer({ min: 1, max: 8 }), (played, n) => {
      const before = JSON.stringify({ played });
      interpreter.step({ played: played as never }, { kind: 'key', t: 0, key: String(n) });
      expect(JSON.stringify({ played })).toBe(before);
    }));
  });
});

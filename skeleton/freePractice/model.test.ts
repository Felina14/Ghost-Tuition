// The free-practice reducer (task 7.3). Pure; no App is named.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../types/judging';
import type { Item } from '../types/lesson';
import { FREE_IDLE, freeStep, readFreeInputResult, type FreeEvent, type FreeState } from './model';

const item = (id: string): Item => ({ id, label: id, pass: { consecutiveCorrect: 1 }, target: { answer: 1 } });
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'c', bodyPart: 'b', expected: '1', actual: '2', hint: 'h' } };
const kinds = (state: FreeState, e: FreeEvent) => freeStep(state, e).effects.map((x) => x.kind);

describe('freeStep', () => {
  it('enters a pass on an item, and switches the item when another is asked during a pass', () => {
    const a = freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'item', item: item('a') }, fromTranscript: false });
    expect(a.state).toEqual({ kind: 'pass', view: { item: item('a'), phase: 'practising', lastStatus: null, lastText: null } });
    expect(a.effects.map((x) => x.kind)).toEqual(['clear-result', 'enter']);
    expect(kinds(a.state, { kind: 'resolved', result: { kind: 'item', item: item('b') }, fromTranscript: true })).toEqual(['clear-result', 'switch']);
  });

  it('shows a message and changes nothing else', () => {
    const out = freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'message', message: 'Try 1 + 2' }, fromTranscript: false });
    expect(out).toEqual({ state: FREE_IDLE, effects: [{ kind: 'message', text: 'Try 1 + 2' }], consumed: true });
  });

  it('lets an ignored Transcript go on to the lesson outside a pass, and drops it during one', () => {
    expect(freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'ignore' }, fromTranscript: true }).consumed).toBe(false);
    const pass = freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'item', item: item('a') }, fromTranscript: false }).state;
    expect(freeStep(pass, { kind: 'resolved', result: { kind: 'ignore' }, fromTranscript: true })).toEqual({ state: pass, effects: [], consumed: true });
  });

  it('records results; a correct one solves the pass and later results are not shown', () => {
    let s = freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'item', item: item('a') }, fromTranscript: false }).state;
    const m = freeStep(s, { kind: 'result', result: MISTAKE, text: 'h' });
    expect(m.state.kind === 'pass' && m.state.view).toMatchObject({ phase: 'practising', lastStatus: 'mistake', lastText: 'h' });
    s = freeStep(m.state, { kind: 'result', result: { status: 'correct' }, text: null }).state;
    expect(s.kind === 'pass' && s.view.phase).toBe('solved');
    expect(freeStep(s, { kind: 'result', result: MISTAKE, text: 'h' })).toEqual({ state: s, effects: [], consumed: false });
  });

  it('leaves a pass by clearing the stage and putting the board back, and does nothing outside a pass', () => {
    const s = freeStep(FREE_IDLE, { kind: 'resolved', result: { kind: 'item', item: item('a') }, fromTranscript: false }).state;
    expect(freeStep(s, { kind: 'leave' })).toEqual({ state: FREE_IDLE, effects: [{ kind: 'clear-result' }, { kind: 'restore' }], consumed: true });
    expect(freeStep(FREE_IDLE, { kind: 'leave' })).toEqual({ state: FREE_IDLE, effects: [], consumed: false });
    expect(freeStep(FREE_IDLE, { kind: 'result', result: { status: 'correct' }, text: null }).consumed).toBe(false);
  });

  it('is deterministic over any sequence of events', () => {
    const ev: fc.Arbitrary<FreeEvent> = fc.oneof(
      fc.record({ kind: fc.constant('resolved' as const), result: fc.oneof(fc.constant({ kind: 'ignore' as const }), fc.constant({ kind: 'message' as const, message: 'm' }), fc.constantFrom('a', 'b').map((id) => ({ kind: 'item' as const, item: item(id) }))), fromTranscript: fc.boolean() }),
      fc.record({ kind: fc.constant('result' as const), result: fc.constantFrom<CheckResult>({ status: 'correct' }, { status: 'uncertain' }, MISTAKE), text: fc.constantFrom(null, 't') }),
      fc.constant({ kind: 'leave' as const }),
    );
    fc.assert(
      fc.property(fc.array(ev, { maxLength: 30 }), (events) => {
        const run = () => events.reduce<{ s: FreeState; n: number }>((acc, e) => {
          const out = freeStep(acc.s, e);
          return { s: out.state, n: acc.n + out.effects.length };
        }, { s: FREE_IDLE, n: 0 });
        expect(run()).toEqual(run());
        // `enter` and `restore` alternate: never two passes on top of each other, never a restore without a pass.
        let depth = 0;
        let s: FreeState = FREE_IDLE;
        for (const e of events) {
          const out = freeStep(s, e);
          for (const x of out.effects) {
            if (x.kind === 'enter') depth += 1;
            if (x.kind === 'restore') depth -= 1;
            expect(depth === 0 || depth === 1).toBe(true);
          }
          s = out.state;
          expect(depth).toBe(s.kind === 'pass' ? 1 : 0);
        }
      }),
    );
  });
});

describe('readFreeInputResult', () => {
  it('accepts the three shapes and rejects anything else', () => {
    expect(readFreeInputResult({ kind: 'ignore' })).toEqual({ kind: 'ignore' });
    expect(readFreeInputResult({ kind: 'message', message: 'Try 1 + 2' })).toEqual({ kind: 'message', message: 'Try 1 + 2' });
    expect(readFreeInputResult({ kind: 'item', item: item('a') })).toEqual({ kind: 'item', item: item('a') });
    for (const bad of [null, undefined, 3, 'x', {}, { kind: 'other' }, { kind: 'message', message: '' }, { kind: 'message', message: '  ' }, { kind: 'message' }, { kind: 'item' }, { kind: 'item', item: { id: '', label: 'x' } }, { kind: 'item', item: { id: 'a' } }]) {
      expect(readFreeInputResult(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

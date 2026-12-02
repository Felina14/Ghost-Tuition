// The Attempt_Trail of the interpreter (abacus-solver task 6.1, Req 6.3, 6.8, 6.9). numRuns comes from the global fast-check setup (100).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, InterpreterInput, JsonObject } from '../../../skeleton/index';
import { MAX_TRAIL_LENGTH } from '../constants';
import { initialState, interpreter } from '../interpreter';
import { stateOf, valueOf } from '../soroban';
import type { AbacusState, ContextInput } from '../types';
import { FRAME_MS, handFrame, toFrameInput } from './helpers';

type Any = InterpreterInput | ContextInput;
const step = (s: AbacusState, i: Any) => interpreter.step(s, i as InterpreterInput);
const target = (): JsonObject => ({ kind: 'add', operands: [4], start: 7, answer: 11, rods: 3, tags: ['ask'] });
const ctx = (reason: ContextInput['reason'] = 'start', supportLevel: ContextInput['supportLevel'] = 'visible'): ContextInput => ({ kind: 'context', t: 0, itemId: 'ask-7-plus-4', target: target(), supportLevel, reason });
const key = (k: string, t = 10): Any => ({ kind: 'key', t, key: k });
const started = (): AbacusState => step(initialState(), ctx()).state;

function feed(s: AbacusState, inputs: readonly Any[]): { state: AbacusState; events: AppEvent[] } {
  let state = s;
  const events: AppEvent[] = [];
  for (const i of inputs) {
    const r = step(state, i);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

describe('Attempt_Trail', () => {
  it('starts empty and adds the board after each accepted move', () => {
    const s0 = started();
    expect(s0.trail).toEqual([]);
    const r = feed(s0, [key('ArrowUp'), key('ArrowUp'), key('b')]);
    expect(r.state.trail.length).toBe(3);
    expect(r.state.trail.map(valueOf)).toEqual([8, 9, 4]);
    expect(r.state.trail[2]).toEqual(r.state.beads);
  });

  it('adds nothing for a rejected move or a key that is not a move', () => {
    const r = feed(started(), [key('ArrowDown'), key('ArrowDown'), key('x'), key('ArrowLeft'), key('ArrowRight')]);
    // 7 is (upper 1, lower 2): two removes are accepted, the third would not be, and keys that are not moves change nothing.
    expect(r.state.trail.map(valueOf)).toEqual([6, 5]);
    const more = feed(r.state, [key('ArrowDown')]);
    expect(more.events.map((e) => e.type)).toEqual(['move-rejected']);
    expect(more.state.trail).toEqual(r.state.trail);
  });

  it('puts the trail in the attempt-end-input payload, as JSON boards', () => {
    const r = feed(started(), [key('ArrowUp'), key('Enter')]);
    const end = r.events[r.events.length - 1] as AppEvent;
    expect(end.type).toBe('attempt-end-input');
    expect(end.payload['trail']).toEqual([[{ upper: 1, lower: 3 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }]]);
    expect(end.payload['state']).toEqual(end.payload['trail'] && (end.payload['trail'] as unknown[])[0]);
    // The button path carries it too.
    const b = step(r.state, { kind: 'attempt-end', t: 20 } as InterpreterInput);
    expect((b.events[0] as AppEvent).payload['trail']).toEqual(end.payload['trail']);
  });

  it('empties on Backspace and on a new item or a retry, and is kept by a support change', () => {
    const moved = feed(started(), [key('ArrowUp'), key('ArrowUp')]).state;
    expect(moved.trail.length).toBe(2);
    expect(step(moved, key('Backspace')).state.trail).toEqual([]);
    expect(step(moved, ctx('start')).state.trail).toEqual([]);
    expect(step(moved, ctx('retry')).state.trail).toEqual([]);
    expect(step(moved, ctx('support', 'faded')).state.trail).toEqual(moved.trail);
  });

  it('keeps at most MAX_TRAIL_LENGTH boards, dropping the oldest', () => {
    const keys: Any[] = [];
    for (let i = 0; i < MAX_TRAIL_LENGTH / 2 + 60; i++) keys.push(key('ArrowUp'), key('ArrowDown'));
    const r = feed(started(), keys);
    expect(r.state.trail.length).toBe(MAX_TRAIL_LENGTH);
    expect(r.state.trail[MAX_TRAIL_LENGTH - 1]).toEqual(r.state.beads);
  });

  it('shows the sum as the prompt of an asked item, never the answer', () => {
    expect(started().prompt).toBe('7 + 4');
    const sub = step(initialState(), { ...ctx(), target: { kind: 'subtract', operands: [45], start: 120, answer: 75, rods: 3, tags: ['ask'] } }).state;
    expect(sub.prompt).toBe('120 - 45');
  });
});

describe('Attempt_Trail properties', () => {
  const keyArb = fc.constantFrom('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'b', 'B', 'x', 'Tab');

  it('has one board per bead-moved event since the last reset, and its last board is the current beads', () => {
    fc.assert(
      fc.property(fc.array(keyArb, { maxLength: 60 }), (keys) => {
        const r = feed(started(), keys.map((k) => key(k)));
        const moved = r.events.filter((e) => e.type === 'bead-moved');
        expect(r.state.trail.length).toBe(Math.min(moved.length, MAX_TRAIL_LENGTH));
        if (moved.length > 0) expect(r.state.trail[r.state.trail.length - 1]).toEqual(r.state.beads);
        // Each trail board is the board of the matching event.
        const tail = moved.slice(-r.state.trail.length);
        tail.forEach((e, i) => expect(e.payload['value']).toBe(valueOf(r.state.trail[i] as AbacusState['beads'])));
      }),
    );
  });

  it('never grows from low-confidence, flagged or right-hand-less frames', () => {
    const kinds = fc.constantFrom('low', 'no-hand', 'held', 'overlap', 'duplicate-label');
    fc.assert(
      fc.property(fc.array(keyArb, { maxLength: 12 }), fc.array(kinds, { minLength: 1, maxLength: 30 }), (keys, losses) => {
        const before = feed(started(), keys.map((k) => key(k))).state;
        const inputs: Any[] = losses.map((k, i) => {
          const a = handFrame({ t: 1000 + i * FRAME_MS }).input;
          return k === 'low' ? toFrameInput(a, { lowConfidence: true }) : k === 'no-hand' ? toFrameInput(a, { noRightHand: true }) : toFrameInput(a, { flags: k as 'held' | 'overlap' | 'duplicate-label' });
        });
        const after = feed(before, inputs);
        expect(after.events).toEqual([]);
        expect(after.state.trail).toEqual(before.trail);
        expect(after.state.beads).toEqual(before.beads);
      }),
    );
  });

  it('is the same on two runs of the same inputs (determinism)', () => {
    fc.assert(
      fc.property(fc.array(keyArb, { maxLength: 40 }), (keys) => {
        const a = feed(started(), keys.map((k) => key(k)));
        const b = feed(started(), keys.map((k) => key(k)));
        expect(a).toEqual(b);
      }),
    );
  });

  it('leaves the existing start state of an ordinary item with an empty trail', () => {
    expect(initialState().trail).toEqual([]);
    expect(stateOf(0)).toEqual(initialState().beads);
  });
});

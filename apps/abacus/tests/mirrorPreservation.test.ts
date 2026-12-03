import { describe, expect, it } from 'vitest';
import type { InterpreterInput, JsonObject } from '../../../skeleton/index';
import { columnAtX, columnCenterX } from '../../../skeleton/index';
import { initialState, interpreter } from '../interpreter';
import { rodAtBoardX, rodCenterX } from '../layout';
import { valueOf } from '../soroban';
import type { AbacusState, ContextInput, Finger, RodIndex } from '../types';

// camera-mirror-fix, task 2.2 (clause 3.6): board column order, rod order and the key map. Rod 0 stays the learner's right on the touch board
// (lean-skeleton Req 1.9). Sentences and numbers are written from the convention (rod 0 is the learner's right), not computed from the code under test.

type Any = InterpreterInput | ContextInput;
const step = (s: AbacusState, i: Any) => interpreter.step(s, i as InterpreterInput);
const target: JsonObject = { kind: 'add', operands: [1, 2], start: 0, answer: 3, rods: 3 };
const started = (): AbacusState => step(initialState(), { kind: 'context', t: 0, itemId: 'x', target, supportLevel: 'visible', reason: 'start' } as ContextInput).state;
const feed = (s: AbacusState, inputs: readonly Any[]): AbacusState => inputs.reduce<AbacusState>((st, i) => step(st, i).state, s);
const key = (k: string): Any => ({ kind: 'key', t: 10, key: k });

describe('camera-mirror-fix preservation: the board and the rods', () => {
  it('board column 0 is the rightmost column, and board x maps back to the same column', () => {
    expect([0, 1, 2].map((c) => columnCenterX(3, c))).toEqual([5 / 6, 0.5, 1 / 6]);
    expect([0, 1, 2].map((c) => columnAtX(3, columnCenterX(3, c)))).toEqual([0, 1, 2]);
    expect([0, 1, 2].map((r) => rodCenterX(r as RodIndex))).toEqual([5 / 6, 0.5, 1 / 6]);
    expect([0.05, 0.5, 0.95].map(rodAtBoardX)).toEqual([2, 1, 0]);
  });



  it('the key map: Left goes to a higher rod, Right to a lower one, Up sets a lower bead, Down removes it, B toggles the upper bead, Backspace resets', () => {
    let s = started();
    expect(s.selected).toBe(0);
    s = feed(s, [key('ArrowLeft')]);
    expect(s.selected).toBe(1);
    s = feed(s, [key('ArrowLeft'), key('ArrowLeft')]);
    expect(s.selected).toBe(2); // stops at the highest rod in use
    s = feed(s, [key('ArrowRight')]);
    expect(s.selected).toBe(1);
    s = feed(s, [key('ArrowUp'), key('ArrowUp')]);
    expect(valueOf(s.beads)).toBe(20);
    s = feed(s, [key('ArrowDown')]);
    expect(valueOf(s.beads)).toBe(10);
    s = feed(s, [key('b')]);
    expect(valueOf(s.beads)).toBe(60);
    s = feed(s, [key('B')]);
    expect(valueOf(s.beads)).toBe(10);
    s = feed(s, [key('Backspace')]);
    expect(valueOf(s.beads)).toBe(0);
  });
});

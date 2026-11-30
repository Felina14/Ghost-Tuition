import { describe, expect, it } from 'vitest';
import type { InterpreterInput, JsonObject } from '../../../skeleton/index';
import { columnAtX, columnCenterX } from '../../../skeleton/index';
import { initialState, interpreter } from '../interpreter';
import { rodAtBoardX, rodAtRawX, rodCenterX } from '../layout';
import { valueOf } from '../soroban';
import type { AbacusState, ContextInput, Finger, RodIndex } from '../types';
import { gestureFrames, toFrameInput } from './helpers';

// camera-mirror-fix, task 2.2 (clause 3.6): board column order, rod order, the key map and the raw-frame rod rule. These pass today and must pass after every
// later task. Sentences and numbers are written from the convention (rod 0 is the learner's right; in the raw frame the learner's right is the image's left),
// not computed from the code under test.

type Any = InterpreterInput | ContextInput;
const step = (s: AbacusState, i: Any) => interpreter.step(s, i as InterpreterInput);
const target: JsonObject = { kind: 'add', operands: [1, 2], start: 0, answer: 3, rods: 3 };
const started = (): AbacusState => step(initialState(), { kind: 'context', t: 0, itemId: 'x', target, supportLevel: 'visible', reason: 'start' } as ContextInput).state;
const feed = (s: AbacusState, inputs: readonly Any[]): AbacusState => inputs.reduce<AbacusState>((st, i) => step(st, i).state, s);
const key = (k: string): Any => ({ kind: 'key', t: 10, key: k });
const gesture = (finger: Finger, dy: number, zone: 0 | 1 | 2): Any[] => gestureFrames(finger, 0, dy, zone, { startT: 0, tipStartY: 0.8 }).map((a) => toFrameInput(a));

describe('camera-mirror-fix preservation: the board and the rods', () => {
  it('board column 0 is the rightmost column, and board x maps back to the same column', () => {
    expect([0, 1, 2].map((c) => columnCenterX(3, c))).toEqual([5 / 6, 0.5, 1 / 6]);
    expect([0, 1, 2].map((c) => columnAtX(3, columnCenterX(3, c)))).toEqual([0, 1, 2]);
    expect([0, 1, 2].map((r) => rodCenterX(r as RodIndex))).toEqual([5 / 6, 0.5, 1 / 6]);
    expect([0.05, 0.5, 0.95].map(rodAtBoardX)).toEqual([2, 1, 0]);
  });

  it('the raw-frame rule: the learner\'s right (raw x below 1/3) is rod 0, the middle is rod 1, the learner\'s left (raw x above 2/3) is rod 2', () => {
    // An independent table: raw x, then the rod.
    const table: ReadonlyArray<readonly [number, RodIndex]> = [[0, 0], [0.1, 0], [0.2, 0], [0.32, 0], [0.4, 1], [0.5, 1], [0.6, 1], [0.7, 2], [0.8, 2], [0.95, 2], [1, 2]];
    for (const [x, rod] of table) expect(rodAtRawX(x), `raw x ${x}`).toBe(rod);
  });

  it('a mid-air gesture in the image-left third moves rod 0, in the middle rod 1, in the image-right third rod 2', () => {
    // The rod that holds beads after the gesture, by index (0 is ones).
    const movedRods = (zone: 0 | 1 | 2): number[] => feed(started(), gesture('thumb', -0.6, zone)).beads.flatMap((r, i) => (r.lower > 0 || r.upper > 0 ? [i] : []));
    expect([movedRods(0), movedRods(1), movedRods(2)]).toEqual([[0], [1], [2]]);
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

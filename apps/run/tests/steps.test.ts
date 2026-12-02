import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CROSSHAIR_SHIFT_FACTOR, CROSSHAIR_STEP } from '../setup/constants';
import { addTap, arrowDirection, currentRole, isComplete, moveCrosshair, promptFor, ROLES, tapFromClick, undoLast } from '../setup/steps';

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const tapArb = fc.record({ x: unit, y: unit });
const dirArb = fc.constantFrom(...(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const)).map((k) => arrowDirection(k) as { dx: number; dy: number });

describe('setup steps', () => {
  it('asks for hero, monster, treasure in that order, then nothing', () => {
    expect(ROLES).toEqual(['hero', 'monster', 'treasure']);
    expect([0, 1, 2, 3].map((n) => currentRole(Array.from({ length: n }, () => ({ x: 0, y: 0 }))))).toEqual(['hero', 'monster', 'treasure', null]);
  });

  it('gives each step a distinct text prompt that says what to tap', () => {
    const prompts = [...ROLES, null].map((r) => promptFor(r));
    expect(new Set(prompts).size).toBe(4);
    expect(prompts[0]).toMatch(/hero/i);
    expect(prompts[1]).toMatch(/monster/i);
    expect(prompts[2]).toMatch(/treasure/i);
  });

  it('never holds more than three taps, and ignores a fourth', () => {
    fc.assert(
      fc.property(fc.array(tapArb, { maxLength: 10 }), (taps) => {
        const out = taps.reduce<readonly { x: number; y: number }[]>((acc, t) => addTap(acc, t), []);
        expect(out.length).toBe(Math.min(3, taps.length));
        expect(out).toEqual(taps.slice(0, 3));
        expect(isComplete(out)).toBe(taps.length >= 3);
      }),
    );
  });

  it('undo returns to the step of the removed tap, and undo after add restores the list', () => {
    fc.assert(
      fc.property(fc.array(tapArb, { maxLength: 2 }), tapArb, (taps, t) => {
        expect(undoLast(addTap(taps, t))).toEqual(taps);
        expect(currentRole(undoLast(addTap(taps, t)))).toBe(currentRole(taps));
      }),
    );
    expect(undoLast([])).toEqual([]);
  });
});

describe('crosshair', () => {
  it('stays inside 0..1 after any run of moves', () => {
    fc.assert(
      fc.property(tapArb, fc.array(fc.tuple(dirArb, fc.boolean()), { maxLength: 200 }), (start, moves) => {
        const end = moves.reduce((p, [d, shift]) => moveCrosshair(p, d, shift), start);
        expect(end.x).toBeGreaterThanOrEqual(0);
        expect(end.x).toBeLessThanOrEqual(1);
        expect(end.y).toBeGreaterThanOrEqual(0);
        expect(end.y).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('moves by CROSSHAIR_STEP, or five times that with Shift, away from the edges', () => {
    const c = { x: 0.5, y: 0.5 };
    expect(moveCrosshair(c, { dx: 1, dy: 0 }, false).x).toBeCloseTo(0.5 + CROSSHAIR_STEP, 12);
    expect(moveCrosshair(c, { dx: 0, dy: -1 }, true).y).toBeCloseTo(0.5 - CROSSHAIR_STEP * CROSSHAIR_SHIFT_FACTOR, 12);
    expect(moveCrosshair({ x: 0, y: 1 }, { dx: -1, dy: 1 }, true)).toEqual({ x: 0, y: 1 });
  });

  it('a move and its opposite cancel when neither hits an edge', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.2, max: 0.8, noNaN: true }), fc.double({ min: 0.2, max: 0.8, noNaN: true }), dirArb, fc.boolean(), (x, y, d, shift) => {
        const back = moveCrosshair(moveCrosshair({ x, y }, d, shift), { dx: -d.dx, dy: -d.dy }, shift);
        expect(back.x).toBeCloseTo(x, 9);
        expect(back.y).toBeCloseTo(y, 9);
      }),
    );
  });

  it('reads only the four arrow keys', () => {
    expect(arrowDirection('Enter')).toBeNull();
    expect(arrowDirection('a')).toBeNull();
    expect(arrowDirection('ArrowDown')).toEqual({ dx: 0, dy: 1 });
  });
});

describe('tapFromClick', () => {
  const box = { left: 100, top: 50, width: 200, height: 100 };
  it('maps a click to 0..1 inside the box and clamps outside it', () => {
    expect(tapFromClick(200, 100, box)).toEqual({ x: 0.5, y: 0.5 });
    expect(tapFromClick(0, 9999, box)).toEqual({ x: 0, y: 1 });
    expect(tapFromClick(1, 1, { ...box, width: 0 })).toBeNull();
  });
  it('is always inside 0..1', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, min: -1e4, max: 1e4 }), fc.double({ noNaN: true, min: -1e4, max: 1e4 }), (cx, cy) => {
        const t = tapFromClick(cx, cy, box);
        expect(t).not.toBeNull();
        expect(t!.x).toBeGreaterThanOrEqual(0);
        expect(t!.x).toBeLessThanOrEqual(1);
        expect(t!.y).toBeGreaterThanOrEqual(0);
        expect(t!.y).toBeLessThanOrEqual(1);
      }),
    );
  });
});

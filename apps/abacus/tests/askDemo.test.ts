// S13: the generated demonstration of an asked sum (abacus-solver design.md, Req 5.6 to 5.8). numRuns comes from the global fast-check setup (100).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DemoStep, JsonValue } from '../../../skeleton/index';
import type { DemoVisual } from '../demo/visual';
import { ASK_TAG } from '../constants';
import { askSteps, describeMove } from '../askDemo';
import { demonstrate } from '../demonstration';
import { stateOf } from '../soroban';
import { solve } from '../solver';
import { solverBoards } from '../sumJudge';
import { readTarget } from '../target';
import type { Operator, Sum } from '../types';
import { resolveAsk } from '../ask';

const boardValue = (raw: JsonValue | undefined): number => {
  const visual = raw as DemoVisual | undefined;
  if (visual?.kind !== 'board') throw new Error('the step has no board');
  return visual.board.columns.reduce((sum, c, i) => sum + (c.upper * 5 + c.lower) * 10 ** i, 0);
};
const rodWord = /\b(ones|tens|hundreds) rod\b/i;
const methodWord = /\((direct|five-complement|ten-complement|combined) method\)$/;

/** Checks one sum: step count, first and last board, board after each Digit_Step, and the captions. */
function check(sum: Sum): void {
  const solved = solve(sum);
  if (!solved.ok) throw new Error(`not solvable: ${JSON.stringify(sum)}`);
  const steps = askSteps(sum, solved);
  const places = new Set(solved.moves.map((m) => m.place));
  expect(steps.length, JSON.stringify(sum)).toBe(places.size + 2);
  expect(boardValue(steps[0]?.visual)).toBe(sum.start);
  expect(boardValue(steps[steps.length - 1]?.visual)).toBe(solved.answer);
  // The board after each Digit_Step is the board after that step's last Move.
  const boards = solverBoards(sum);
  let end = 0;
  const order = [...places];
  for (let k = 0; k < order.length; k++) {
    end += solved.moves.filter((m) => m.place === order[k]).length;
    expect(boardValue(steps[k + 1]?.visual), JSON.stringify(sum)).toBe(boardValue({ kind: 'board', board: { columns: (boards[end - 1] as ReturnType<typeof stateOf>).map((r) => ({ upper: r.upper, lower: r.lower, value: 0, label: '' })), inUse: 3, selected: null, highlight: null } }));
    const caption = (steps[k + 1] as DemoStep).caption;
    expect(caption, caption).toMatch(rodWord);
    expect(caption, caption).toMatch(methodWord);
  }
  for (const s of steps) {
    expect(s.caption.trim().length).toBeGreaterThan(0);
    expect((s.visual as DemoVisual | undefined)?.kind).toBe('board');
  }
}

describe('S13: askSteps', () => {
  it('has the right shape for every one of the 1000 start values, with three operands each, for both operators', () => {
    // Operands are spread over the range with a fixed multiplier, so the run is repeatable; each is cut to keep the result in scope.
    for (let start = 0; start <= 999; start++) {
      for (let k = 1; k <= 3; k++) {
        const raw = (start * 37 + k * 211) % 1000;
        check({ start, operator: '+', operand: Math.min(raw, 999 - start) });
        check({ start, operator: '-', operand: Math.min(raw, start) });
      }
    }
  });

  it('has the right shape for random sums', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), fc.integer({ min: 0, max: 999 }), fc.constantFrom<Operator>('+', '-'), (a, b, operator) => {
        const start = operator === '+' ? Math.min(a, 999 - b) : Math.max(a, b);
        check({ start, operator, operand: b });
      }),
    );
  });

  it('has the right shape for the edge sums', () => {
    for (const s of [
      { start: 0, operator: '+', operand: 0 },
      { start: 999, operator: '-', operand: 999 },
      { start: 0, operator: '+', operand: 999 },
      { start: 999, operator: '-', operand: 0 },
      { start: 99, operator: '+', operand: 1 },
      { start: 100, operator: '-', operand: 1 },
      { start: 455, operator: '+', operand: 544 },
    ] as Sum[]) check(s);
  });

  it('says nothing changes for an operand of 0', () => {
    const sum: Sum = { start: 12, operator: '+', operand: 0 };
    const solved = solve(sum);
    if (!solved.ok) throw new Error('unreachable');
    const steps = askSteps(sum, solved);
    expect(steps.map((s) => s.caption)).toEqual(['Start: 12. Bones shows you 12 + 0.', 'To add 0 changes nothing. Answer: 12. Now you try.']);
  });

  it('is deterministic, and highlights the rod of each Digit_Step', () => {
    const sum: Sum = { start: 47, operator: '+', operand: 38 };
    const solved = solve(sum);
    if (!solved.ok) throw new Error('unreachable');
    expect(askSteps(sum, solved)).toEqual(askSteps(sum, solved));
    const hl = askSteps(sum, solved).map((s) => ((s.visual as DemoVisual | undefined)?.kind === 'board' ? (s.visual as DemoVisual).board.highlight : 'x'));
    expect(hl).toEqual([null, 1, 0, null]);
  });
});

describe('describeMove (Req 5.7)', () => {
  it('names the rod and the action in words, and says carry or borrow for a higher rod', () => {
    expect(describeMove({ rod: 1, bead: 'lower', count: 2, direction: 'toward', method: 'direct', place: 1 })).toBe('Tens rod: push 2 lower beads up to the beam');
    expect(describeMove({ rod: 0, bead: 'lower', count: 1, direction: 'away', method: 'direct', place: 0 })).toBe('Ones rod: pull 1 lower bead away from the beam');
    expect(describeMove({ rod: 2, bead: 'upper', count: 1, direction: 'toward', method: 'direct', place: 2 })).toBe('Hundreds rod: bring the upper bead down to the beam');
    expect(describeMove({ rod: 0, bead: 'upper', count: 1, direction: 'away', method: 'direct', place: 0 })).toBe('Ones rod: lift the upper bead away from the beam');
    expect(describeMove({ rod: 1, bead: 'lower', count: 1, direction: 'toward', method: 'ten-complement', place: 0 })).toBe('Carry to the tens rod: push 1 lower bead up to the beam');
    expect(describeMove({ rod: 1, bead: 'lower', count: 1, direction: 'away', method: 'ten-complement', place: 0 }, '-')).toBe('Borrow from the tens rod: pull 1 lower bead away from the beam');
  });

  it('gives the worked example of the design for 7 + 4', () => {
    const sum: Sum = { start: 7, operator: '+', operand: 4 };
    const solved = solve(sum);
    if (!solved.ok) throw new Error('unreachable');
    expect(askSteps(sum, solved)[1]?.caption).toBe(
      'Carry to the tens rod: push 1 lower bead up to the beam. Ones rod: lift the upper bead away from the beam. Ones rod: pull 1 lower bead away from the beam (ten-complement method)',
    );
  });
});

describe('demonstrate dispatches on the ask tag', () => {
  it('gives the solver steps for an asked item, and the same output as askSteps', () => {
    const r = resolveAsk({ text: '47 + 38', source: 'typed', explicit: true });
    expect(r.kind).toBe('item');
    if (r.kind !== 'item') return;
    const target = readTarget(r.item);
    expect(target?.tags).toContain(ASK_TAG);
    const sum: Sum = { start: 47, operator: '+', operand: 38 };
    const solved = solve(sum);
    if (!solved.ok) throw new Error('unreachable');
    expect(demonstrate(r.item)).toEqual(askSteps(sum, solved));
    expect(r.item.demo).toEqual(askSteps(sum, solved).map((s) => s.caption));
  });

  it('leaves an item without the tag, or an unsolvable ask item, on the existing path', () => {
    const base = { id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, demo: ['The abacus is empty', 'Push 1 bottom bead up to the beam with your thumb'] };
    const noTag = { ...base, target: { kind: 'add', start: 1, operands: [2], answer: 3, rods: 3, tags: [] } };
    const out = demonstrate(noTag as never);
    expect(out?.[0]?.caption).toBe('The abacus is empty');
    const unsolvable = { ...base, target: { kind: 'add', start: 900, operands: [900], answer: 999, rods: 3, tags: [ASK_TAG] } };
    expect(demonstrate(unsolvable as never)?.[0]?.caption).toBe('The abacus is empty');
  });
});

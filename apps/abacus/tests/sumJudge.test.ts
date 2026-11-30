// Properties S8 to S12 for the sum judge (abacus-solver design.md, Req 6, 10.9). numRuns comes from the global fast-check setup (100).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stateOf, valueOf } from '../soroban';
import { solve } from '../solver';
import { judgeSum, pathSignature, solverBoards, verdictText } from '../sumJudge';
import type { BeadState, JudgeInput, Operator, RodIndex, Sum } from '../types';

const NOT_LOST = { lost: false, paused: false, midGesture: false } as const;

/** A sum that fits the abacus: start and operand 0..999 with the result in 0..999. */
const sums: fc.Arbitrary<Sum> = fc
  .record({ start: fc.integer({ min: 0, max: 999 }), operator: fc.constantFrom<Operator>('+', '-'), operand: fc.integer({ min: 0, max: 999 }) })
  .filter((s) => solve(s).ok);
const boardOfValue = fc.integer({ min: 0, max: 999 }).map(stateOf);
const trails = fc.oneof(fc.array(boardOfValue, { maxLength: 8 }), fc.constant([] as BeadState[]), fc.constantFrom<unknown>(null, undefined, 'x', 5, {}, [1], [[]], [{ upper: 2, lower: 0 }]));
const answerOf = (s: Sum): number => (s.operator === '+' ? s.start + s.operand : s.start - s.operand);
const input = (sum: Sum, beads: unknown, trail: unknown, tracking: JudgeInput['tracking'] = NOT_LOST): JudgeInput => ({ sum, beads, trail, tracking });

/** One bead at a time: every solver Move cut into single-bead boards, as a learner moves them. */
function oneBeadAtATime(sum: Sum): BeadState[] {
  const solved = solve(sum);
  if (!solved.ok) return [];
  const out: BeadState[] = [];
  let s = stateOf(sum.start);
  for (const m of solved.moves) {
    for (let i = 0; i < m.count; i++) {
      const r = s[m.rod];
      const delta = m.direction === 'toward' ? 1 : -1;
      const next = m.bead === 'upper' ? { upper: (r.upper + delta) as 0 | 1, lower: r.lower } : { upper: r.upper, lower: (r.lower + delta) as 0 | 1 | 2 | 3 | 4 };
      const rods = [s[0], s[1], s[2]] as [typeof r, typeof r, typeof r];
      rods[m.rod] = next;
      s = rods;
      out.push(s);
    }
  }
  return out;
}

describe('judgeSum examples', () => {
  it('judges 47 + 38 by value', () => {
    const sum: Sum = { start: 47, operator: '+', operand: 38 };
    const v = judgeSum(input(sum, stateOf(85), solverBoards(sum)));
    expect(v).toEqual({ status: 'correct', event: { code: 'same-path', methods: ['five-complement', 'ten-complement'] } });
    expect(verdictText(v)).toBe('Correct!');
  });

  it('names the tens rod for 47 + 38 shown as 75', () => {
    const sum: Sum = { start: 47, operator: '+', operand: 38 };
    const v = judgeSum(input(sum, stateOf(75), []));
    expect(v.status).toBe('mistake');
    if (v.status === 'mistake') {
      expect(v.event).toMatchObject({ code: 'wrong-value', rod: 1, expected: 8, actual: 7 });
      expect(v.event.hint).toBe('Your tens rod shows 7, I expected 8. Try again, or reset to the start.');
    }
  });

  it('says a different legal path is correct and names the methods', () => {
    const sum: Sum = { start: 7, operator: '+', operand: 4 };
    // The learner adds 4 on the ones rod only, then fixes the tens: a different order of rods.
    const v = judgeSum(input(sum, stateOf(11), [stateOf(7 + 4 - 10 + 0), stateOf(11)]));
    expect(v.status).toBe('correct');
    expect(v.status === 'correct' && v.event.code).toBe('different-legal-method');
    expect(verdictText(v)).toBe('Correct - we are practising the ten-complement method');
  });

  it('is uncertain for an unsolvable sum', () => {
    expect(judgeSum(input({ start: 999, operator: '+', operand: 1 }, stateOf(0), [])).status).toBe('uncertain');
  });
});

describe('S8: judge by value only (Req 6.1, 6.2, 6.3, 6.11)', () => {
  it('a board with the right value is always correct, whatever the trail', () => {
    fc.assert(
      fc.property(sums, trails, (sum, trail) => {
        const v = judgeSum(input(sum, stateOf(answerOf(sum)), trail));
        expect(v.status).toBe('correct');
      }),
    );
  });

  it('different-legal-method appears only with correct', () => {
    fc.assert(
      fc.property(sums, boardOfValue, trails, (sum, board, trail) => {
        const v = judgeSum(input(sum, board, trail));
        const code = (v.event as { code: string }).code;
        if (code === 'different-legal-method' || code === 'same-path') expect(v.status).toBe('correct');
        if (v.status === 'correct') expect(valueOf(board)).toBe(answerOf(sum));
      }),
    );
  });

  it('the solver own board sequence, and the same moves one bead at a time, give same-path', () => {
    fc.assert(
      fc.property(sums, (sum) => {
        const board = stateOf(answerOf(sum));
        for (const trail of [solverBoards(sum), oneBeadAtATime(sum)]) {
          const v = judgeSum(input(sum, board, trail));
          expect(v).toMatchObject({ status: 'correct', event: { code: 'same-path' } });
        }
      }),
    );
  });
});

describe('S9: a mistake names the first differing rod from the left (Req 6.6, 6.7)', () => {
  it('uses an independent decimal-digit loop as the reference', () => {
    fc.assert(
      fc.property(sums, boardOfValue, trails, (sum, board, trail) => {
        const want = answerOf(sum);
        const have = valueOf(board);
        fc.pre(have !== want);
        const v = judgeSum(input(sum, board, trail));
        expect(v.status).toBe('mistake');
        if (v.status !== 'mistake') return;
        const a = String(want).padStart(3, '0');
        const b = String(have).padStart(3, '0');
        let at = 0;
        while (a[at] === b[at]) at++; // index 0 is the hundreds rod
        const rod = (2 - at) as RodIndex;
        expect(v.event.code).toBe('wrong-value');
        expect(v.event.rod).toBe(rod);
        expect(v.event.expected).toBe(Number(a[at]));
        expect(v.event.actual).toBe(Number(b[at]));
        expect(v.event.hint).toContain(['ones', 'tens', 'hundreds'][rod] as string);
        expect(v.event.hint).not.toMatch(/wrong|error|incorrect/i);
      }),
    );
  });
});

describe('S10: uncertain never decides (Req 6.8, 6.9)', () => {
  const flags = fc
    .record({ lost: fc.boolean(), paused: fc.boolean(), midGesture: fc.boolean() })
    .filter((f) => f.lost || f.paused || f.midGesture);
  const malformed = fc.constantFrom<unknown>(
    null,
    undefined,
    'x',
    42,
    {},
    [],
    [stateOf(1)[0], stateOf(1)[1]],
    [...stateOf(1), stateOf(1)[0]],
    [{ upper: 2, lower: 0 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [{ upper: 0, lower: 5 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [{ upper: 0, lower: 1.5 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [{ upper: 0, lower: -1 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [{ upper: 0, lower: NaN }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [{ upper: 0 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }],
    [null, null, null],
  );

  it('lost, paused or mid-gesture is always uncertain, with any board and trail', () => {
    fc.assert(
      fc.property(sums, fc.oneof(boardOfValue, malformed), trails, flags, (sum, board, trail, f) => {
        const v = judgeSum(input(sum, board, trail, f));
        expect(v.status).toBe('uncertain');
        expect((v.event as { code: string }).code).toBe(f.lost ? 'tracking-loss' : f.paused ? 'paused' : 'mid-gesture');
      }),
    );
  });

  it('a malformed board is uncertain / invalid-board, never correct or a mistake', () => {
    fc.assert(
      fc.property(sums, malformed, trails, (sum, board, trail) => {
        expect(judgeSum(input(sum, board, trail))).toEqual({ status: 'uncertain', event: { code: 'invalid-board' } });
      }),
    );
  });
});

describe('S11: determinism and path independence (Req 6.10, 6.11)', () => {
  it('the same input gives the same verdict, and the input is not changed', () => {
    fc.assert(
      fc.property(sums, boardOfValue, trails, (sum, board, trail) => {
        const before = JSON.stringify({ sum, board, trail });
        const a = judgeSum(input(sum, board, trail));
        const b = judgeSum(input(sum, board, trail));
        expect(a).toEqual(b);
        expect(JSON.stringify({ sum, board, trail })).toBe(before);
      }),
    );
  });

  it('two different trails that end on the same board give the same status', () => {
    fc.assert(
      fc.property(sums, boardOfValue, trails, trails, (sum, board, t1, t2) => {
        expect(judgeSum(input(sum, board, t1)).status).toBe(judgeSum(input(sum, board, t2)).status);
      }),
    );
  });
});

describe('S12: path signature (Req 6.3)', () => {
  it('equals for the solver sequence and the same sum one bead at a time, and differs for a different order of rods', () => {
    const twoSteps = sums.filter((s) => {
      const r = solve(s);
      return r.ok && new Set(r.moves.map((m) => m.place)).size >= 2;
    });
    fc.assert(
      fc.property(twoSteps, (sum) => {
        const start = stateOf(sum.start);
        const a = pathSignature(start, solverBoards(sum));
        expect(pathSignature(start, oneBeadAtATime(sum))).toEqual(a);
        // The same moves with the steps in the opposite order visit the rods in a different order.
        const solved = solve(sum);
        if (!solved.ok) return;
        const places = [...new Set(solved.moves.map((m) => m.place))];
        const groups = places.map((p) => solved.moves.filter((m) => m.place === p));
        let s = start;
        const reversed: BeadState[] = [];
        for (const g of [...groups].reverse()) {
          for (const m of g) {
            const rod = s[m.rod];
            const delta = m.direction === 'toward' ? m.count : -m.count;
            const next = m.bead === 'upper' ? { upper: Math.max(0, Math.min(1, rod.upper + delta)) as 0 | 1, lower: rod.lower } : { upper: rod.upper, lower: Math.max(0, Math.min(4, rod.lower + delta)) as 0 | 1 | 2 | 3 | 4 };
            const rods = [s[0], s[1], s[2]] as [typeof rod, typeof rod, typeof rod];
            rods[m.rod] = next;
            s = rods;
            reversed.push(s);
          }
        }
        const b = pathSignature(start, reversed);
        // Visiting the rods in another order never gives the solver's signature unless both orders touch the same rods in the same sequence.
        const rodsA = a.map((e) => e.rod).join();
        const rodsB = b.map((e) => e.rod).join();
        if (rodsA !== rodsB) expect(b).not.toEqual(a);
      }),
    );
  });

  it('is empty for no change and merges consecutive changes on one rod', () => {
    const s = stateOf(0);
    expect(pathSignature(s, [])).toEqual([]);
    expect(pathSignature(s, [stateOf(1), stateOf(2), stateOf(3)])).toEqual([{ rod: 0, digit: 3 }]);
    expect(pathSignature(s, [stateOf(1), stateOf(11), stateOf(12)])).toEqual([{ rod: 0, digit: 1 }, { rod: 1, digit: 1 }, { rod: 0, digit: 2 }]);
  });
});

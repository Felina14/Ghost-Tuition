// Exhaustive tests of the soroban solver (abacus-solver design.md properties S1 to S4; Req 3.1 to 3.7, 10.1 to 10.7). Not random: every start 0..999 and every
// operand 0..999, for both operators (1,000,000 pairs each), is run through the real `solve` once, and each property reads the recorded result.
// The checker below is integer-only: it keeps the rods in typed arrays and calls no `applyMove`, so the run stays fast enough for `npm test`.
// Speed: the full pass of 2,000,000 pairs took about 0.7 s on the developer laptop (the pass logs its own time), so the Req 10.5 fallback (table fast path) is not used.
import { beforeAll, describe, expect, it } from 'vitest';
import { MAX_ANSWER, MAX_SOLVER_MOVES, METHOD_NAMES } from '../constants';
import { solve } from '../solver';
import type { Method, Operator } from '../types';
import { referenceSteps } from './solver.reference';

/** Per-test timeout for the one full pass over 2,000,000 pairs. Thirty seconds is far above the measured run, so a slow machine does not fail the test falsely. */
const EXHAUSTIVE_TIMEOUT_MS = 30000;
const OPERATORS: readonly Operator[] = ['+', '-'];

interface Report {
  pairs: number;
  inScope: number;
  rejected: number;
  maxMoves: number;
  failures: string[];
  /** One example per operator and label, for the README (task 10.3). */
  examples: Map<string, { start: number; operand: number }>;
  rejectionFailures: string[];
  elapsedMs: number;
}

const rodsU = new Int8Array(3);
const rodsL = new Int8Array(3);

function fail(r: Report, msg: string): void {
  if (r.failures.length < 20) r.failures.push(msg);
}

/** Checks one solved sum with integer arithmetic only. Returns on the first problem for that sum. */
function checkSolved(r: Report, op: Operator, start: number, operand: number, answer: number, moves: readonly { rod: number; bead: string; count: number; direction: string; method: string; place: number }[], methods: readonly string[]): void {
  const tag = `${start} ${op} ${operand}`;
  const expected = op === '+' ? start + operand : start - operand;
  if (answer !== expected) return fail(r, `${tag}: answer ${answer} != ${expected}`);
  for (let i = 0; i < 3; i++) {
    const digit = Math.floor(start / 10 ** i) % 10;
    rodsU[i] = digit >= 5 ? 1 : 0;
    rodsL[i] = digit % 5;
  }
  if (moves.length > MAX_SOLVER_MOVES) return fail(r, `${tag}: ${moves.length} moves`);
  if (moves.length > r.maxMoves) r.maxMoves = moves.length;

  let prevRod = -1;
  let prevPlace = 3;
  let prevBeadWasLower = false;
  for (const m of moves) {
    const k = m.rod;
    if (k < 0 || k > 2 || !Number.isInteger(k)) return fail(r, `${tag}: rod ${k}`);
    if (m.bead === 'upper') {
      if (m.count !== 1) return fail(r, `${tag}: upper count ${m.count}`);
      if (m.direction === 'toward') {
        if (rodsU[k] !== 0) return fail(r, `${tag}: upper bead not available`);
        rodsU[k] = 1;
      } else if (m.direction === 'away') {
        if (rodsU[k] !== 1) return fail(r, `${tag}: upper bead not at the beam`);
        rodsU[k] = 0;
      } else return fail(r, `${tag}: direction ${m.direction}`);
    } else if (m.bead === 'lower') {
      if (!(m.count >= 1 && m.count <= 4) || !Number.isInteger(m.count)) return fail(r, `${tag}: lower count ${m.count}`);
      if (m.direction === 'toward') {
        if (4 - (rodsL[k] as number) < m.count) return fail(r, `${tag}: not enough lower beads away`);
        rodsL[k] = (rodsL[k] as number) + m.count;
      } else if (m.direction === 'away') {
        if ((rodsL[k] as number) < m.count) return fail(r, `${tag}: not enough lower beads at the beam`);
        rodsL[k] = (rodsL[k] as number) - m.count;
      } else return fail(r, `${tag}: direction ${m.direction}`);
    } else return fail(r, `${tag}: bead ${m.bead}`);
    if ((rodsU[k] as number) < 0 || (rodsU[k] as number) > 1 || (rodsL[k] as number) < 0 || (rodsL[k] as number) > 4) return fail(r, `${tag}: board out of range`);
    // Order: places never go up; inside a step the rods never go up; inside a rod the upper bead comes before the lower beads.
    if (m.place > prevPlace) return fail(r, `${tag}: place order`);
    if (m.place < prevPlace) {
      prevRod = -1;
      prevBeadWasLower = false;
    }
    if (m.rod < m.place) return fail(r, `${tag}: move below its place`);
    if (prevRod !== -1 && m.rod > prevRod) return fail(r, `${tag}: rod order inside a step`);
    if (m.rod === prevRod && m.bead === 'upper' && prevBeadWasLower) return fail(r, `${tag}: upper bead after lower beads`);
    prevRod = m.rod;
    prevPlace = m.place;
    prevBeadWasLower = m.bead === 'lower';
  }
  const finalDigits = [expected % 10, Math.floor(expected / 10) % 10, Math.floor(expected / 100)];
  for (let i = 0; i < 3; i++) {
    const want = finalDigits[i] as number;
    const got = 5 * (rodsU[i] as number) + (rodsL[i] as number);
    if (got !== want) return fail(r, `${tag}: rod ${i} shows ${got}, expected ${want}`);
  }

  // Labels against the independent reference (S2).
  const steps = referenceSteps(op, start, operand);
  const seenPlaces: number[] = [];
  const seenMethods: string[] = [];
  for (const m of moves) {
    if (seenPlaces[seenPlaces.length - 1] !== m.place) {
      seenPlaces.push(m.place);
      seenMethods.push(m.method);
    } else if (seenMethods[seenMethods.length - 1] !== m.method) return fail(r, `${tag}: two labels in one step`);
  }
  if (seenPlaces.length !== steps.length) return fail(r, `${tag}: ${seenPlaces.length} steps, reference has ${steps.length}`);
  const distinct: string[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i] as { place: number; method: Method };
    if (seenPlaces[i] !== s.place) return fail(r, `${tag}: step place ${seenPlaces[i]} != ${s.place}`);
    if (seenMethods[i] !== s.method) return fail(r, `${tag}: place ${s.place} labelled ${seenMethods[i]}, reference ${s.method}`);
    if (!distinct.includes(s.method)) distinct.push(s.method);
    const key = `${op} ${s.method}`;
    if (!r.examples.has(key)) r.examples.set(key, { start, operand });
  }
  if (methods.length !== distinct.length || methods.some((x, i) => x !== distinct[i])) return fail(r, `${tag}: methods list ${methods.join(',')} != ${distinct.join(',')}`);
}

let report: Report;

beforeAll(() => {
  const t0 = performance.now();
  const r: Report = { pairs: 0, inScope: 0, rejected: 0, maxMoves: 0, failures: [], examples: new Map(), rejectionFailures: [], elapsedMs: 0 };
  for (const op of OPERATORS) {
    for (let start = 0; start <= MAX_ANSWER; start++) {
      for (let operand = 0; operand <= MAX_ANSWER; operand++) {
        r.pairs++;
        const expected = op === '+' ? start + operand : start - operand;
        const res = solve({ start, operator: op, operand });
        if (expected >= 0 && expected <= MAX_ANSWER) {
          r.inScope++;
          if (!res.ok) {
            fail(r, `${start} ${op} ${operand}: rejected (${res.reason})`);
            continue;
          }
          checkSolved(r, op, start, operand, res.answer, res.moves, res.methods);
        } else {
          r.rejected++;
          const reason = op === '+' ? 'overflow' : 'negative';
          if (res.ok || res.reason !== reason || res.message.length === 0 || /wrong|error/i.test(res.message)) {
            if (r.rejectionFailures.length < 20) r.rejectionFailures.push(`${start} ${op} ${operand}: ${JSON.stringify(res).slice(0, 80)}`);
          }
        }
      }
    }
  }
  r.elapsedMs = performance.now() - t0;
  report = r;
  console.info(`solver exhaustive pass: ${r.pairs} pairs, ${r.inScope} in scope, ${r.rejected} out of scope, max ${r.maxMoves} moves, ${Math.round(r.elapsedMs)} ms`);
}, EXHAUSTIVE_TIMEOUT_MS);

describe('solver, exhaustive over every start and operand (S1 to S4)', () => {
  it('covers the whole grid for both operators', () => {
    expect(report.pairs).toBe(2 * 1000 * 1000);
    expect(report.inScope + report.rejected).toBe(report.pairs);
    // Half of each operator's grid is in scope (500,500 for the triangle plus the diagonal).
    expect(report.inScope).toBe(2 * 500500);
  });

  it('S1: every move is legal, every board is valid, and the moves give exactly the arithmetic answer', () => {
    expect(report.failures.filter((f) => !/label|step|methods list|two labels/.test(f))).toEqual([]);
    expect(report.maxMoves).toBeLessThanOrEqual(MAX_SOLVER_MOVES);
    expect(report.maxMoves).toBeGreaterThan(0);
  });

  it('S2: every Digit_Step label equals the independent reference, steps run from the highest place, and the methods list is in first-use order', () => {
    expect(report.failures).toEqual([]);
  });

  it('S3: every out-of-scope pair is rejected with overflow for + and negative for -, with a kind message', () => {
    expect(report.rejectionFailures).toEqual([]);
  });

  it('S4: at least one in-scope sum produces each of the four methods, for both operators', () => {
    for (const op of OPERATORS) for (const m of METHOD_NAMES) expect(report.examples.has(`${op} ${m}`), `${op} ${m}`).toBe(true);
  });

  it('records the first example of each method for the README', () => {
    const lines = [...report.examples.entries()].sort().map(([k, v]) => `${v.start} ${k.startsWith('+') ? '+' : '-'} ${v.operand}  ${k.slice(2)}`);
    console.info(`solver examples:\n${lines.join('\n')}`);
    expect(lines.length).toBe(8);
  });
});

describe('solver, rejection of out-of-range values (S3 edges, Req 1.4, 1.5)', () => {
  const edges: [string, number, number][] = [
    ['negative start', -1, 1],
    ['start above 999', 1000, 1],
    ['negative operand', 1, -1],
    ['operand above 999', 1, 1000],
    ['fractional start', 1.5, 1],
    ['fractional operand', 1, 1.5],
    ['NaN start', NaN, 1],
    ['NaN operand', 1, NaN],
    ['Infinity', Infinity, 1],
    ['-Infinity', 1, -Infinity],
    ['negative zero start', -0, 1],
    ['negative zero operand', 1, -0],
    ['huge', Number.MAX_SAFE_INTEGER, 1],
  ];
  for (const op of OPERATORS) {
    for (const [name, a, b] of edges) {
      it(`${op}: ${name} gives out-of-range and does not throw`, () => {
        const res = solve({ start: a, operator: op, operand: b });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.reason).toBe('out-of-range');
          expect(res.message.length).toBeGreaterThan(0);
          expect(res.message).not.toMatch(/wrong|error/i);
        }
      });
    }
  }

  it('gives out-of-range for an operator other than + and -, and for values that are not numbers, without throwing', () => {
    const bad = [
      { start: 1, operator: '*', operand: 1 },
      { start: 1, operator: '', operand: 1 },
      { start: '1', operator: '+', operand: 1 },
      { start: 1, operator: '+', operand: null },
      { start: undefined, operator: '+', operand: 1 },
    ];
    for (const b of bad) {
      const res = solve(b as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe('out-of-range');
    }
    expect(() => solve(null as never)).not.toThrow();
    expect(() => solve(undefined as never)).not.toThrow();
  });

  it('accepts the scope edges 0 and 999', () => {
    expect(solve({ start: 0, operator: '+', operand: 0 })).toEqual({ ok: true, answer: 0, moves: [], methods: [] });
    expect(solve({ start: 999, operator: '-', operand: 999 }).ok).toBe(true);
    expect(solve({ start: 0, operator: '+', operand: 999 }).ok).toBe(true);
    expect(solve({ start: 999, operator: '+', operand: 0 }).ok).toBe(true);
  });
});

describe('solver, worked examples', () => {
  it('shows the carry first, then the rod, for 7 + 4', () => {
    const r = solve({ start: 7, operator: '+', operand: 4 });
    expect(r).toEqual({
      ok: true,
      answer: 11,
      methods: ['ten-complement'],
      moves: [
        { rod: 1, bead: 'lower', count: 1, direction: 'toward', method: 'ten-complement', place: 0 },
        { rod: 0, bead: 'upper', count: 1, direction: 'away', method: 'ten-complement', place: 0 },
        { rod: 0, bead: 'lower', count: 1, direction: 'away', method: 'ten-complement', place: 0 },
      ],
    });
  });

  it('works left to right and keeps the label through a cascade for 99 + 1', () => {
    const r = solve({ start: 99, operator: '+', operand: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.methods).toEqual(['ten-complement']);
      expect(r.moves[0]).toMatchObject({ rod: 2, direction: 'toward', place: 0 });
      expect(r.moves.every((m) => m.method === 'ten-complement' && m.place === 0)).toBe(true);
    }
  });

  it('borrows through zeros for 100 - 1', () => {
    const r = solve({ start: 100, operator: '-', operand: 1 });
    expect(r.ok && r.answer).toBe(99);
    if (r.ok) expect(r.methods).toEqual(['ten-complement']);
  });

  it('applies the hundreds digit first for 120 - 45', () => {
    const r = solve({ start: 120, operator: '-', operand: 45 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.answer).toBe(75);
      const places = r.moves.map((m) => m.place);
      expect(places).toEqual([...places].sort((a, b) => b - a));
    }
  });
});

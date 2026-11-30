// The soroban method solver (abacus-solver design.md "Solver"). Pure and total: the same Sum always gives the same SolverResult, it reads no clock, random source,
// DOM, camera or network, and it never throws for any input. Operand digits are applied from the hundreds rod to the ones rod, as soroban is taught.
// It decides nothing about a learner's answer; the judge compares values (Req 6).
import { MAX_ANSWER, METHOD_NAMES, SOLVER_RODS } from './constants';
import { SOLVER_MESSAGES } from './messages';
import type { Method, Move, RodIndex, SolverReason, SolverResult, Sum } from './types';

const reject = (reason: SolverReason): SolverResult => ({ ok: false, reason, message: SOLVER_MESSAGES[reason] });

/** A value the solver accepts as a start value or an operand: a whole number 0 to 999. `-0` is rejected so that no input has two spellings (design Decision on Req 1.5). */
function inScope(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && !Object.is(n, -0) && n >= 0 && n <= MAX_ANSWER;
}

/** The upper bead (0 or 1) and the number of lower beads (0 to 4) that show a rod digit 0 to 9. */
const upperOf = (digit: number): number => (digit >= 5 ? 1 : 0);
const lowerOf = (digit: number): number => digit % 5;

/**
 * True when turning `from` into `to` on one rod moves no bead the opposite way to another: the upper bead and the lower beads either both move toward the
 * beam, both move away, or only one of them moves (the "direct" rule of Req 2.4 and 2.5).
 */
function isDirect(from: number, to: number): boolean {
  const du = upperOf(to) - upperOf(from);
  const dl = lowerOf(to) - lowerOf(from);
  return !((du > 0 && dl < 0) || (du < 0 && dl > 0));
}

/** The Method of one Digit_Step from the rod digit `d` and the operand digit `o` at the moment the step starts (Req 2.4 and 2.5). */
function classify(operator: '+' | '-', d: number, o: number): Method {
  if (operator === '+') {
    if (d + o <= 9) return isDirect(d, d + o) ? 'direct' : 'five-complement';
    return isDirect(d, d - (10 - o)) ? 'ten-complement' : 'combined';
  }
  if (d >= o) return isDirect(d, d - o) ? 'direct' : 'five-complement';
  return isDirect(d, d + 10 - o) ? 'ten-complement' : 'combined';
}

/** Mutable working state of one solve: the three rod digits, the Moves so far and the label and place of the Digit_Step being applied. */
interface Work {
  readonly d: number[];
  readonly out: Move[];
  method: Method;
  place: RodIndex;
}

/** Turn the digit on `rod` into `to`: the upper-bead Move first, then one lower-bead Move (Req 2.8). Every Move is legal by construction. */
function setDigit(w: Work, rod: number, to: number): void {
  const from = w.d[rod] as number;
  const du = upperOf(to) - upperOf(from);
  const dl = lowerOf(to) - lowerOf(from);
  if (du !== 0) w.out.push({ rod: rod as RodIndex, bead: 'upper', count: 1, direction: du > 0 ? 'toward' : 'away', method: w.method, place: w.place });
  if (dl !== 0) w.out.push({ rod: rod as RodIndex, bead: 'lower', count: Math.abs(dl), direction: dl > 0 ? 'toward' : 'away', method: w.method, place: w.place });
  w.d[rod] = to;
}

/** Add `n` (1 to 9) on `rod`. A carry goes to the next higher rod first and is applied with the same rules, so a cascade keeps the step's label (Req 2.6, 2.7). False if it would pass rod 2. */
function addDigit(w: Work, rod: number, n: number): boolean {
  if (rod >= SOLVER_RODS) return false;
  const d = w.d[rod] as number;
  if (d + n <= 9) {
    setDigit(w, rod, d + n);
    return true;
  }
  if (!addDigit(w, rod + 1, 1)) return false;
  setDigit(w, rod, d + n - 10);
  return true;
}

/** Take away `n` (1 to 9) on `rod`. A borrow comes from the next higher rod first and is applied with the same rules. False if it would pass rod 2. */
function subDigit(w: Work, rod: number, n: number): boolean {
  if (rod >= SOLVER_RODS) return false;
  const d = w.d[rod] as number;
  if (d >= n) {
    setDigit(w, rod, d - n);
    return true;
  }
  if (!subDigit(w, rod + 1, 1)) return false;
  setDigit(w, rod, d + 10 - n);
  return true;
}

/** The authentic bead-move sequence for `sum`, or a rejection with a message for the learner (Req 1 and 2). */
export function solve(sum: Sum): SolverResult {
  const start: unknown = sum?.start;
  const operand: unknown = sum?.operand;
  const operator: unknown = sum?.operator;
  if (!inScope(start) || !inScope(operand) || (operator !== '+' && operator !== '-')) return reject('out-of-range');
  const answer = operator === '+' ? start + operand : start - operand;
  if (answer > MAX_ANSWER) return reject('overflow');
  if (answer < 0) return reject('negative');

  const w: Work = { d: [start % 10, Math.floor(start / 10) % 10, Math.floor(start / 100)], out: [], method: 'direct', place: 0 };
  const o = [operand % 10, Math.floor(operand / 10) % 10, Math.floor(operand / 100)] as const;
  const methods: Method[] = [];
  for (let place = SOLVER_RODS - 1; place >= 0; place--) {
    const n = o[place] as number;
    if (n === 0) continue;
    w.method = classify(operator, w.d[place] as number, n);
    w.place = place as RodIndex;
    if (!(operator === '+' ? addDigit(w, place, n) : subDigit(w, place, n))) return reject('out-of-range');
    if (!methods.includes(w.method)) methods.push(w.method);
  }
  return { ok: true, answer, moves: w.out, methods };
}

/** Every method label, in the order of the design, for callers that list them. */
export const ALL_METHODS: readonly Method[] = METHOD_NAMES;

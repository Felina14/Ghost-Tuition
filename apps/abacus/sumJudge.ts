// Judges the learner's board for an asked sum (abacus-solver design.md "Sum judge", Req 6). Pure: the same input always gives the same verdict, and it reads no
// clock, random source, DOM or network. Only the final VALUE decides `correct` or `mistake` (Req 6.1, 6.11). The path the learner took is read only to choose between
// two kinds of `correct` (the same path as the solver, or a different legal one). Tracking loss, a pause or a half-finished gesture is `uncertain`, never a mistake.
import { CORRECT_SAME_MESSAGE, correctDifferentMessage, wrongValueMessage } from './messages';
import { applyMove, stateOf, valueOf } from './soroban';
import { solve } from './solver';
import type { BeadState, JudgeInput, Method, Move, RodIndex, RodState, Sum, SumVerdict } from './types';

/** A rod from untrusted data: `upper` is 0 or 1 and `lower` is a whole number 0 to 4. */
function readRod(v: unknown): RodState | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const { upper, lower } = v as { upper?: unknown; lower?: unknown };
  if ((upper !== 0 && upper !== 1) || typeof lower !== 'number' || !Number.isInteger(lower) || lower < 0 || lower > 4) return null;
  return { upper, lower: lower as RodState['lower'] };
}

/** A Board_State from untrusted data (the event payload): exactly three valid rods, or `null`. */
export function readBoard(v: unknown): BeadState | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const a = readRod(v[0]);
  const b = readRod(v[1]);
  const c = readRod(v[2]);
  return a === null || b === null || c === null ? null : [a, b, c];
}

/** A trail from untrusted data: a list of valid boards, or `null` when it is missing or any entry is not a board. */
function readTrail(v: unknown): readonly BeadState[] | null {
  if (!Array.isArray(v)) return null;
  const out: BeadState[] = [];
  for (const x of v) {
    const b = readBoard(x);
    if (b === null) return null;
    out.push(b);
  }
  return out;
}

const digitOf = (r: RodState): number => 5 * r.upper + r.lower;

/** One entry of a path: a rod and the digit it reached. */
export interface PathEntry {
  readonly rod: RodIndex;
  readonly digit: number;
}

/**
 * The coarse shape of a path: the rods worked on, in order, and the digit each reached. Walking the boards from `initial`, a change on a rod starts a new entry
 * unless the previous entry was on the same rod, in which case that entry takes the new digit. The learner moves one bead at a time and the solver moves several
 * lower beads at once, so comparing boards one by one would call almost every honest attempt different (design Decision 7).
 */
export function pathSignature(initial: BeadState, boards: readonly BeadState[]): readonly PathEntry[] {
  const out: PathEntry[] = [];
  let prev = initial;
  for (const b of boards) {
    for (const rod of [2, 1, 0] as const) {
      if (digitOf(b[rod]) === digitOf(prev[rod])) continue;
      const last = out[out.length - 1];
      if (last !== undefined && last.rod === rod) out[out.length - 1] = { rod, digit: digitOf(b[rod]) };
      else out.push({ rod, digit: digitOf(b[rod]) });
    }
    prev = b;
  }
  return out;
}

/** The boards after each solver Move, starting from the start value. Empty when the sum is not solvable. */
export function solverBoards(sum: Sum): readonly BeadState[] {
  const solved = solve(sum);
  if (!solved.ok) return [];
  let state = stateOf(sum.start);
  const out: BeadState[] = [];
  for (const m of solved.moves as readonly Move[]) {
    const r = applyMove(state, { rod: m.rod, bead: m.bead, direction: m.direction === 'toward' ? 'set' : 'remove', count: m.count });
    if (!r.ok) return out; // cannot happen for a solver Move; stop rather than invent a state
    state = r.state;
    out.push(state);
  }
  return out;
}

const samePath = (a: readonly PathEntry[], b: readonly PathEntry[]): boolean => a.length === b.length && a.every((e, i) => e.rod === (b[i] as PathEntry).rod && e.digit === (b[i] as PathEntry).digit);

/** Judge one asked-sum attempt. Decision order (first match wins): tracking flags, the sum, the board, then the value. */
export function judgeSum(input: JudgeInput): SumVerdict {
  const t = input.tracking;
  if (t?.lost === true) return { status: 'uncertain', event: { code: 'tracking-loss' } };
  if (t?.paused === true) return { status: 'uncertain', event: { code: 'paused' } };
  if (t?.midGesture === true) return { status: 'uncertain', event: { code: 'mid-gesture' } };

  const solved = solve(input.sum);
  if (!solved.ok) return { status: 'uncertain', event: { code: 'invalid-target' } };
  const beads = readBoard(input.beads);
  if (beads === null) return { status: 'uncertain', event: { code: 'invalid-board' } };

  const actual = valueOf(beads);
  if (actual === solved.answer) {
    const trail = readTrail(input.trail);
    const initial = stateOf(input.sum.start);
    const same = trail !== null && samePath(pathSignature(initial, trail), pathSignature(initial, solverBoards(input.sum)));
    return { status: 'correct', event: { code: same ? 'same-path' : 'different-legal-method', methods: solved.methods as readonly Method[] } };
  }

  // The first rod from the left (hundreds, tens, ones) whose digit differs. A rod's value is its digit, so the digits of the two values are the rod values.
  for (const rod of [2, 1, 0] as const) {
    const have = digitOf(beads[rod]);
    const want = Math.floor(solved.answer / 10 ** rod) % 10;
    if (have !== want) return { status: 'mistake', event: { code: 'wrong-value', rod, expected: want, actual: have, hint: wrongValueMessage(rod, have, want) } };
  }
  // Unreachable: values differ, so some rod differs. Not a mistake if it ever happens.
  return { status: 'uncertain', event: { code: 'invalid-board' } };
}

/** The text to show for a verdict, from the templates (Req 6.13). `null` for a verdict that shows no text of its own. */
export function verdictText(v: SumVerdict): string | null {
  if (v.status === 'correct') return v.event.code === 'same-path' ? CORRECT_SAME_MESSAGE : correctDifferentMessage(v.event.methods);
  if (v.status === 'mistake') return v.event.hint;
  return null;
}

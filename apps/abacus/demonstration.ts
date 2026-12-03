// The generated demonstration of a Phantom Abacus item (first-run-fixes 5.6): an animated bead board built from lesson data, with no recording. Pure: it reads the item's
// `target` and `demo` text and never the Interpreter's state, and it never decides whether anything is correct.
import type { DemoStep, Item } from '../../skeleton/index';
import type { BoardState } from './board/types';
import { ASK_TAG } from './constants';
import { askSteps } from './askDemo';
import { ROD_SHORT, rodLabel } from './hints';
import { stateOf, valueOf } from './soroban';
import { solve } from './solver';
import { readTarget } from './target';
import type { BeadState, RodIndex, RodState } from './types';

const RODS: readonly RodIndex[] = [2, 1, 0];

/** The board the Skeleton draws for the beads: a column per rod, `rods` of them in use, and the rod of the move just made highlighted. */
export function boardOf(beads: BeadState, inUse: number, moved: RodIndex | null): BoardState {
  return {
    columns: beads.map((r, i) => ({ upper: r.upper, lower: r.lower, value: 5 * r.upper + r.lower, label: rodLabel(i as RodIndex), short: ROD_SHORT[i as RodIndex] })),
    inUse,
    selected: null,
    highlight: moved === null ? null : moved,
    // The number the board shows (its columns give digits), so the value above the board matches it during the demonstration too.
    total: valueOf(beads),
  };
}

const withRod = (s: BeadState, rod: RodIndex, next: RodState): BeadState => [rod === 0 ? next : s[0], rod === 1 ? next : s[1], rod === 2 ? next : s[2]];

/**
 * The beads before the first move and after every move, from the start value to the answer. Rods are taken from the highest to the lowest. On a rod the upper bead
 * moves first and then the lower beads, which is the order the item's `demo` text gives (for example "+5, then -1" for a complement). A rod that does not change
 * makes no move.
 */
function moves(start: BeadState, answer: BeadState): { readonly state: BeadState; readonly rod: RodIndex | null }[] {
  const out: { state: BeadState; rod: RodIndex | null }[] = [{ state: start, rod: null }];
  let current = start;
  for (const rod of RODS) {
    const want = answer[rod];
    if (current[rod].upper !== want.upper) {
      current = withRod(current, rod, { upper: want.upper, lower: current[rod].lower });
      out.push({ state: current, rod });
    }
    if (current[rod].lower !== want.lower) {
      current = withRod(current, rod, { upper: current[rod].upper, lower: want.lower });
      out.push({ state: current, rod });
    }
  }
  return out;
}

/**
 * One `board` step for each line of the item's `demo` text, with the board that line describes, and a last step that shows the answer. The first line shows the start
 * value. The remaining lines are lined up from the end with the moves, so the last line always shows the answer, and a line that only explains (such as the reason for a
 * complement) keeps the board of the move before it. `null` when the item has no valid target or no `demo` text (the Skeleton then falls back).
 */
export function demonstrate(item: Item): readonly DemoStep[] | null {
  const target = readTarget(item);
  // An asked sum (abacus-solver): the steps come from the solver, one board step per Digit_Step. Any other item, and an ask item that is not solvable, takes the path below.
  if (target !== null && target.tags.includes(ASK_TAG) && (target.kind === 'add' || target.kind === 'subtract') && target.operands.length === 1) {
    const sum = { start: target.start, operator: target.kind === 'add' ? ('+' as const) : ('-' as const), operand: target.operands[0] as number };
    const solved = solve(sum);
    if (solved.ok) return askSteps(sum, solved);
  }
  const lines = item.demo;
  if (target === null || lines === undefined || lines.length === 0) return null;
  const boards = moves(stateOf(target.start), stateOf(target.answer));
  const k = boards.length - 1;
  const offset = lines.length - 1 - k;
  const steps: DemoStep[] = lines.map((caption, i) => {
    const at = i === 0 ? 0 : Math.max(0, Math.min(k, i - offset));
    const b = boards[at] as { state: BeadState; rod: RodIndex | null };
    return { caption, visual: { kind: 'board', board: boardOf(b.state, target.rods, b.rod) } };
  });
  steps.push({ caption: `Now the abacus shows ${target.answer}`, visual: { kind: 'board', board: boardOf(stateOf(target.answer), target.rods, null) } });
  return steps;
}

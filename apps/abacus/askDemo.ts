// The generated demonstration of an asked sum (abacus-solver design.md "Generated demonstration", Req 5.6 to 5.9). Pure and output only: it turns the solver's
// moves into board steps and captions, and it never decides whether anything is correct. The board is built with the same `boardOf` as every other demonstration.
import type { DemoStep } from '../../skeleton/index';
import { boardOf } from './demonstration';
import { ROD_NAMES } from './hints';
import { applyMove, stateOf } from './soroban';
import type { BeadState, Method, Move, Operator, RodIndex, SolverResult, Sum } from './types';

type Solved = Extract<SolverResult, { ok: true }>;

/** The bead action in plain words, as taught: lower beads are pushed up to the beam or pulled away from it, the upper bead is brought down or lifted away. */
function action(m: Move): string {
  if (m.bead === 'upper') return m.direction === 'toward' ? 'bring the upper bead down to the beam' : 'lift the upper bead away from the beam';
  const beads = m.count === 1 ? '1 lower bead' : `${m.count} lower beads`;
  return m.direction === 'toward' ? `push ${beads} up to the beam` : `pull ${beads} away from the beam`;
}

/**
 * One Move in words, naming the rod: "Tens rod: push 2 lower beads up to the beam". A Move on a higher rod than its Digit_Step is a carry (addition) or a borrow
 * (subtraction): "Carry to the tens rod: push 1 lower bead up to the beam".
 */
export function describeMove(m: Move, operator: Operator = '+'): string {
  const rod = ROD_NAMES[m.rod];
  if (m.rod === m.place) return `${rod.charAt(0).toUpperCase()}${rod.slice(1)} rod: ${action(m)}`;
  return `${operator === '+' ? 'Carry to' : 'Borrow from'} the ${rod} rod: ${action(m)}`;
}

const board = (state: BeadState, moved: RodIndex | null) => ({ kind: 'board' as const, board: boardOf(state, 3, moved) });

/**
 * The steps: the start board, one step for each Digit_Step (the board after all of its Moves, the step's rod highlighted, a caption naming each rod and the method),
 * and the answer board. An operand of 0 has no Digit_Step: the start step and an answer step that says nothing changes.
 */
export function askSteps(sum: Sum, solved: Solved): readonly DemoStep[] {
  const verb = sum.operator === '+' ? 'add' : 'take away';
  const steps: DemoStep[] = [{ caption: `Start: ${sum.start}. Bones shows you ${sum.start} ${sum.operator} ${sum.operand}.`, visual: board(stateOf(sum.start), null) }];

  let state = stateOf(sum.start);
  let i = 0;
  while (i < solved.moves.length) {
    const place = (solved.moves[i] as Move).place;
    const group: Move[] = [];
    while (i < solved.moves.length && (solved.moves[i] as Move).place === place) group.push(solved.moves[i++] as Move);
    for (const m of group) {
      const r = applyMove(state, { rod: m.rod, bead: m.bead, direction: m.direction === 'toward' ? 'set' : 'remove', count: m.count });
      if (r.ok) state = r.state;
    }
    const method: Method = (group[0] as Move).method;
    steps.push({ caption: `${group.map((m) => describeMove(m, sum.operator)).join('. ')} (${method} method)`, visual: board(state, place) });
  }

  const tail = `Answer: ${solved.answer}. Now you try.`;
  steps.push({ caption: solved.moves.length === 0 ? `To ${verb} 0 changes nothing. ${tail}` : tail, visual: board(stateOf(solved.answer), null) });
  return steps;
}

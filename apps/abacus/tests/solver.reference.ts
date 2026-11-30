// An independent reference classifier for the soroban methods (abacus-solver design.md property S2, Req 3.5, 10.7).
// Written from the rules of Req 2.4 and 2.5 in plain digit arithmetic. It imports nothing from `solver.ts` and never uses bead state: the label of a
// Digit_Step depends only on the start digit of that place and the operand digit of that place, because a carry or borrow only reaches higher rods,
// which have already had their own step.
import type { Method } from '../types';

/** "Direct" test for removing or adding `c` beads' worth on a rod showing `d`, from the digit rules only (no bead moves opposite to another). */
function canAddDirect(d: number, c: number): boolean {
  // Adding c (1..9) with d + c <= 9: lower beads only if c < 5, the free upper bead plus lower beads if c >= 5.
  return c < 5 ? (d % 5) + c <= 4 : d < 5 && (d % 5) + (c - 5) <= 4;
}
function canRemoveDirect(d: number, c: number): boolean {
  // Removing c (1..9) with d >= c: from the lower beads if c < 5, the upper bead plus lower beads if c >= 5.
  return c < 5 ? d % 5 >= c : d >= 5 && d % 5 >= c - 5;
}

/** The method of one Digit_Step, from the rod digit `d` (0..9) and the operand digit `o` (1..9). */
export function referenceMethod(operator: '+' | '-', d: number, o: number): Method {
  if (operator === '+') {
    if (d + o <= 9) return canAddDirect(d, o) ? 'direct' : 'five-complement';
    return canRemoveDirect(d, 10 - o) ? 'ten-complement' : 'combined';
  }
  if (d >= o) return canRemoveDirect(d, o) ? 'direct' : 'five-complement';
  return canAddDirect(d, 10 - o) ? 'ten-complement' : 'combined';
}

/** The labelled Digit_Steps of a sum, highest place first, skipping zero operand digits. */
export function referenceSteps(operator: '+' | '-', start: number, operand: number): { place: number; method: Method }[] {
  const out: { place: number; method: Method }[] = [];
  for (let place = 2; place >= 0; place--) {
    const o = Math.floor(operand / 10 ** place) % 10;
    if (o === 0) continue;
    const d = Math.floor(start / 10 ** place) % 10;
    out.push({ place, method: referenceMethod(operator, d, o) });
  }
  return out;
}

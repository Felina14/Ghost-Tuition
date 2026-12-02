// Every learner-facing sentence of the abacus-solver spec, in one table (design.md "Messages"). Pure and static: the same input gives the same text.
// The voice model may rephrase these for speech, but the captions are always these templates, and nothing here decides a result.
import { HINTS, ROD_NAMES } from './hints';
import type { Method, ParseErrorCode, RodIndex, SolverReason } from './types';

/** Text for a rejected sum, by reason. Kind in tone; never "wrong" or "error". */
export const SOLVER_MESSAGES: Readonly<Record<SolverReason, string>> = {
  overflow: 'This abacus has three rods, so it shows 0 to 999. Try a sum whose answer is 999 or less.',
  negative: 'This abacus does not show negative numbers. Try a sum whose answer is 0 or more.',
  'out-of-range': 'I can use whole numbers from 0 to 999. Try a sum like 47 + 38.',
};

/** Text for text that is not a sum, by code. Each names what to type. */
export const PARSE_MESSAGES: Readonly<Record<ParseErrorCode, string>> = {
  'not-a-sum': 'Try a sum like 47 + 38 or 120 - 45.',
  'too-many-digits': 'Use numbers up to 999. Try a sum like 47 + 38.',
  'unsupported-operator': 'I know + and - on the soroban. Try a sum like 47 + 38.',
};

/** Shown while tracking is lost. Never a mistake (theme.md "Paused state"). */
export const TRACKING_LOSS_MESSAGE = "I can't see your hand. Hold it up in front of the camera. Nothing counts while I cannot see you.";

/** Shown when the value is right and the path is the solver's. */
export const CORRECT_SAME_MESSAGE = 'Correct!';

/** The method names in order of first use, joined by " and " (Req 6.4). */
export function methodList(methods: readonly Method[]): string {
  return methods.join(' and ');
}

/** The note for a right value reached by a different legal path (Req 6.3). With no method (an operand of 0) it is just "Correct!". */
export function correctDifferentMessage(methods: readonly Method[]): string {
  return methods.length === 0 ? CORRECT_SAME_MESSAGE : `Correct - we are practising the ${methodList(methods)} method`;
}

/** The hint for a wrong answer on a lesson item: the value expected and the value the board showed, then what to do. */
export function wrongAnswerHint(expected: number, actual: number): string {
  return `I expected ${expected} and saw ${actual}. ${HINTS['wrong-value']}`;
}

/** The hint for a wrong value: the first rod from the left that differs, with the digit it shows and the digit expected (Req 6.7). */
export function wrongValueMessage(rod: RodIndex, actual: number, expected: number): string {
  return `Your ${ROD_NAMES[rod]} rod shows ${actual}, I expected ${expected}. Try again, or reset to the start.`;
}

/** The label of the "Ask Bones a sum" control and field, and its example text (abacus-solver Req 5.1). */
export const ASK_LABEL = 'Ask Bones a sum';
export const ASK_HINT = 'Try 47 + 38 or 120 - 45';

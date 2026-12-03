// The checker of rib-xylophone: a small Interpreter and the rule that judges what it reports. Pure: the same input always gives the same result.
// TODO: replace the counting example with what this app teaches. Keep the three statuses, and return `uncertain` whenever the code cannot tell.
import type { AppEvent, CheckResult, Interpreter, Item, JsonValue } from '../../skeleton/index';

/** The smallest value the example counts to. */
export const MIN_VALUE = 0;
/** The largest value the example counts to. Nine keeps one digit on screen; change it with the rule. */
export const MAX_VALUE = 9;

export interface State {
  readonly value: number;
}

/** Up and Down change the value; Enter gives it as the answer. Every other input is ignored. */
export const interpreter: Interpreter<State> = {
  eventTypes: ['answered'],
  initial: () => ({ value: MIN_VALUE }),
  step(state, input) {
    if (input.kind === 'context') return { state: { value: MIN_VALUE }, events: [] };
    if (input.kind !== 'key' || input.repeat === true) return { state, events: [] };
    if (input.key === 'ArrowUp') return { state: { value: Math.min(MAX_VALUE, state.value + 1) }, events: [] };
    if (input.key === 'ArrowDown') return { state: { value: Math.max(MIN_VALUE, state.value - 1) }, events: [] };
    if (input.key === 'Enter') return { state, events: [{ type: 'answered', payload: { value: state.value } }] };
    return { state, events: [] };
  },
  inProgress: () => false,
  resetGesture: (state) => state,
  committed: (state): JsonValue => ({ value: state.value }),
};

/** The answer an item asks for (`target.answer`), or null when the item has none the rule can read. */
export function answerOf(item: Item | null): number | null {
  const answer = item?.target?.['answer'];
  return typeof answer === 'number' && Number.isInteger(answer) ? answer : null;
}

/** Judges an `answered` event. No readable answer or value gives `uncertain`, never `mistake`. Other events give no result. */
export function onAppEvent(event: AppEvent, item: Item | null): CheckResult | null {
  if (event.type !== 'answered') return null;
  const expected = answerOf(item);
  const actual = event.payload['value'];
  if (expected === null || typeof actual !== 'number') return { status: 'uncertain' };
  if (actual === expected) return { status: 'correct' };
  return { status: 'mistake', mistake: { code: 'wrong-value', bodyPart: 'value', expected: String(expected), actual: String(actual), hint: `Make it ${expected}.` } };
}

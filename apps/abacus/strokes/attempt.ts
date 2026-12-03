import type { Stroke } from '../../../skeleton/index';

/** The strokes captured since the last Clear or Done, in the order they ended (Req 4.1). */
export interface AttemptState {
  readonly strokes: readonly Stroke[];
}

export type AttemptAction =
  | { readonly type: 'add'; readonly stroke: Stroke }
  | { readonly type: 'undoLast' }
  | { readonly type: 'clear' }
  | { readonly type: 'done' };

export interface AttemptStep {
  readonly state: AttemptState;
  /** Set only by `done`: the Stroke_Attempt to normalise and judge. `add`, `undoLast` and `clear` deliver nothing (Req 4.3, 4.4). */
  readonly attempt: readonly Stroke[] | null;
}

export const EMPTY_ATTEMPT: AttemptState = { strokes: [] };

/**
 * The attempt buffer as a pure reducer. `done` returns the attempt (possibly empty, which normalises to
 * "not normalisable") and empties the buffer. `undoLast` on an empty buffer changes nothing.
 */
export function reduceAttempt(state: AttemptState, action: AttemptAction): AttemptStep {
  switch (action.type) {
    case 'add':
      return { state: { strokes: [...state.strokes, action.stroke] }, attempt: null };
    case 'undoLast':
      return { state: state.strokes.length === 0 ? state : { strokes: state.strokes.slice(0, -1) }, attempt: null };
    case 'clear':
      return { state: state.strokes.length === 0 ? state : EMPTY_ATTEMPT, attempt: null };
    case 'done':
      return { state: EMPTY_ATTEMPT, attempt: state.strokes };
  }
}

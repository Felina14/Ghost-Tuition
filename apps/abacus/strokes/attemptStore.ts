import type { Stroke } from '../../../skeleton/index';
import { EMPTY_ATTEMPT, reduceAttempt, type AttemptAction, type AttemptState } from './attempt';

/**
 * The attempt buffer as a small observable holder around the pure `reduceAttempt`. The Touch_Canvas redraws its
 * trail from it and the stroke controls read it, so the writing exists in one place only, as stroke data.
 * It keeps no pixels (Req 2.11) and sends nothing anywhere (Req 15.3).
 */
export interface AttemptStore {
  state(): AttemptState;
  add(stroke: Stroke): void;
  undoLast(): void;
  clear(): void;
  /** Returns the attempt and empties the buffer (Req 4.2). */
  done(): readonly Stroke[];
  subscribe(listener: () => void): () => void;
}

export function createAttemptStore(): AttemptStore {
  let state: AttemptState = EMPTY_ATTEMPT;
  const listeners = new Set<() => void>();
  const apply = (action: AttemptAction): readonly Stroke[] | null => {
    const r = reduceAttempt(state, action);
    const changed = r.state !== state;
    state = r.state;
    if (changed) listeners.forEach((l) => l());
    return r.attempt;
  };
  return {
    state: () => state,
    add: (stroke) => void apply({ type: 'add', stroke }),
    undoLast: () => void apply({ type: 'undoLast' }),
    clear: () => void apply({ type: 'clear' }),
    done: () => apply({ type: 'done' }) ?? [],
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

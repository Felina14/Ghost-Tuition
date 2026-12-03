// Test-only fixtures. They know nothing about any App.
import type { AppEvent, Interpreter, InterpreterInput, JsonValue } from '../../skeleton/types/judging';

export interface HoldState {
  readonly candidate: number | null;
  readonly since: number | null;
  readonly fired: boolean;
  readonly committed: readonly number[];
}

/** The value an input carries: the number in a typed transcript, rounded to one decimal place and scaled by 10. Any other input carries none. */
export const valueOf = (input: InterpreterInput): number | null =>
  input.kind === 'transcript' && Number.isFinite(Number(input.transcript.text)) ? Math.round(Number(input.transcript.text) * 10) : null;

/**
 * Hold-a-value-for-N-ms. A value held for `holdMs` (measured only with input.t) emits `held`.
 * The key "Enter" commits the current candidate at once and emits `key-commit`.
 */
export function holdInterpreter(holdMs: number): Interpreter<HoldState> {
  const initial: HoldState = { candidate: null, since: null, fired: false, committed: [] };
  return {
    eventTypes: ['held', 'key-commit'],
    initial: () => initial,
    step(state, input) {
      if (input.kind === 'key') {
        if (input.key === 'Enter' && state.candidate !== null) {
          const event: AppEvent = { type: 'key-commit', payload: { value: state.candidate, t: input.t } };
          return { state: { ...initial, committed: [...state.committed, state.candidate] }, events: [event] };
        }
        return { state, events: [] };
      }
      const v = valueOf(input);
      if (v === null) return { state, events: [] };
      if (state.candidate !== v) return { state: { ...state, candidate: v, since: input.t, fired: false }, events: [] };
      if (!state.fired && state.since !== null && input.t - state.since >= holdMs) {
        const event: AppEvent = { type: 'held', payload: { value: v, t: input.t } };
        return { state: { ...state, fired: true, committed: [...state.committed, v] }, events: [event] };
      }
      return { state, events: [] };
    },
    inProgress: (s) => s.candidate !== null && !s.fired,
    resetGesture: (s) => ({ ...initial, committed: s.committed }),
    committed: (s): JsonValue => [...s.committed],
  };
}

/** Would emit one event for every input it sees. Used to prove dropped frames never reach it. */
export function chattyInterpreter(): Interpreter<number> {
  return {
    eventTypes: ['tick'],
    initial: () => 0,
    step: (n, input) => ({ state: n + 1, events: [{ type: 'tick', payload: { n, t: input.t } }] }),
    inProgress: () => true,
    resetGesture: () => 0,
    committed: (n) => n,
  };
}

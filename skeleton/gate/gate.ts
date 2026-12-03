// The lesson gate (lean-skeleton Decision 12). With no camera there is no calibration and no tracking loss: a lesson is Active, or Paused
// because the learner pressed Pause. Nothing is judged or committed while it is Paused (correctness.md).

/** Shown in place of a result while the lesson is paused. */
export const PAUSE_MESSAGE = 'Paused';
/** Announced when the lesson goes on after a pause. */
export const RESUME_MESSAGE = 'Resumed';

export type GatePhase = 'Active' | 'Paused';
export type PauseStatus = 'Active' | 'Paused';

export interface GateState {
  readonly phase: GatePhase;
}

export type GateEffect =
  /** Reset the Interpreter gesture and clear attempt buffers. */
  | { readonly type: 'pause' }
  /** Restart the current attempt. */
  | { readonly type: 'resume' }
  | { readonly type: 'announce'; readonly message: string };

/** The gate every lesson starts with: Active. */
export const ACTIVE_GATE: GateState = { phase: 'Active' };

/** Pause_Status: Paused only in the Paused phase. */
export function pauseStatus(state: GateState): PauseStatus {
  return state.phase === 'Paused' ? 'Paused' : 'Active';
}

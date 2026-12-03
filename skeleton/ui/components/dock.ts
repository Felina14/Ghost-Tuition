/** The two things the status dock can show, from the most to the least important. */
export type DockMessage = 'pause-card' | 'status-card';

export interface DockState {
  /** The learner pressed Pause. */
  readonly manualPause: boolean;
  /** A hint with no body part to point at, or null. */
  readonly hint: string | null;
}

/**
 * Which one message the dock shows. Pure. A pause the learner asked for wins over a hint: only one message shows at a time, and a more important one
 * replaces a less important one. `null` when there is nothing to say.
 */
export function dockPriority(state: DockState): DockMessage | null {
  if (state.manualPause) return 'pause-card';
  if (state.hint !== null && state.hint.trim().length > 0) return 'status-card';
  return null;
}

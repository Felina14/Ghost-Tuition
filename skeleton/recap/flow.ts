import { diagnostic } from '../diagnostic';
import type { LessonManifest, LessonState } from '../types/lesson';
import type { RecapGenerator, SessionRecap } from '../types/recap';
import { buildRecap } from './build';
import { resolveRequest } from './plain';

export type RecapPhase = 'Idle' | 'ShowingPlain' | 'Closed';

/** What the recap panel shows. `text` is display text only: render it with `textContent`. */
export interface RecapView {
  readonly phase: RecapPhase;
  readonly text: string;
}

export interface RecapFlowDeps {
  readonly manifest: LessonManifest;
  /** The App's id, used in diagnostics. */
  readonly appId: string;
  readonly generator?: RecapGenerator;
  /** Starts a new lesson session by the same path the Shell uses. Called with no arguments (Req 14.4). */
  readonly newSession: () => void;
}

export interface RecapFlow {
  view(): RecapView;
  subscribe(listener: () => void): () => void;
  /** The Lesson_Engine reports the lesson complete. If the gate is Paused the recap waits for `resume` or `endSession`. */
  lessonComplete(snapshot: LessonState, paused: boolean): void;
  /** The learner ends the session from the Shell. Works even while Paused. */
  endSession(snapshot: LessonState): void;
  /** The gate left Paused. Emits a recap that was waiting. */
  resume(): void;
  close(): void;
  /** Starts a new session through `newSession()` and closes the panel. No state is carried over. */
  practiseAgain(): void;
}

/**
 * The recap flow (design.md, "Flow"). It holds the current text only. It reads Lesson_State only through `buildRecap` on a
 * snapshot it is given, imports no Lesson_Engine code, and offers no way to change a lesson (Req 14.1, 14.3). The text is the
 * Plain_Recap and nothing leaves the browser (lean-skeleton removed the relay's creative recap).
 */
export function createRecapFlow(deps: RecapFlowDeps): RecapFlow {
  const listeners = new Set<() => void>();
  let phase: RecapPhase = 'Idle';
  let text = '';
  let pending: LessonState | null = null; // lesson completed while Paused

  const notify = (): void => listeners.forEach((l) => l());

  function emit(snapshot: LessonState): void {
    if (phase !== 'Idle') return; // once per session
    pending = null;
    const recap: SessionRecap = buildRecap(snapshot, deps.manifest);
    const req = resolveRequest(recap, deps.generator, (m) => void diagnostic('recap', deps.appId, m));
    phase = 'ShowingPlain';
    text = req.plainText;
    notify();
  }

  return {
    view: () => ({ phase, text }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    lessonComplete(snapshot, paused) {
      if (phase !== 'Idle') return;
      if (paused) pending = snapshot;
      else emit(snapshot);
    },
    endSession(snapshot) {
      emit(snapshot);
    },
    resume() {
      if (pending !== null) emit(pending);
    },
    close() {
      if (phase === 'Idle' || phase === 'Closed') return;
      phase = 'Closed';
      notify();
    },
    practiseAgain() {
      if (phase === 'Idle' || phase === 'Closed') return;
      phase = 'Closed';
      notify();
      deps.newSession();
    },
  };
}

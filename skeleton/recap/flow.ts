import type { Clock } from '../clock';
import { RECAP_LABEL_MAX_CHARS, RECAP_MAX_LABELS, RECAP_TIMEOUT_MS, MAX_RECAP_CHARS } from '../constants';
import { diagnostic } from '../diagnostic';
import type { ClientMessage, RelayMessage, SpeechLanguage } from '../voice/events';
import type { LessonManifest, LessonState } from '../types/lesson';
import type { RecapGenerator, SessionRecap } from '../types/recap';
import { buildRecap } from './build';
import { resolveRequest } from './plain';

/**
 * The only part of the voice link the recap uses (Req 13.2): send one `recap_request`, listen for the reply.
 * `send` returns false when the socket is not open, which means the Relay is not available.
 */
export interface RelayLike {
  send(message: ClientMessage): boolean;
  /** Returns an unsubscribe function. */
  onMessage(listener: (message: RelayMessage) => void): () => void;
}

export type RecapPhase = 'Idle' | 'ShowingPlain' | 'Requesting' | 'ShowingCreative' | 'Closed';

/** What the recap panel shows. `text` is display text only: render it with `textContent`. */
export interface RecapView {
  readonly phase: RecapPhase;
  readonly text: string;
  /** True when `text` came from the Relay ("Made by AI"). */
  readonly creative: boolean;
  /** The beat the App asked for, in beats per minute, or null when it asked for none (or asked for one that is not valid). */
  readonly beatBpm: number | null;
}

export interface RecapFlowDeps {
  readonly manifest: LessonManifest;
  /** The App's id, used in diagnostics. */
  readonly appId: string;
  readonly generator?: RecapGenerator;
  readonly relay: RelayLike;
  readonly clock: Clock;
  readonly newId: () => string;
  /** Starts a new lesson session by the same path the Shell uses. Called with no arguments (Req 14.4). */
  readonly newSession: () => void;
  /** The learner's active speech language, or `en-US` (Req 13.1). */
  readonly language?: SpeechLanguage;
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
  /** Call now and then (for example once a second). Ends a request that has waited RECAP_TIMEOUT_MS. */
  tick(): void;
  close(): void;
  /** Starts a new session through `newSession()` and closes the panel. No state is carried over. */
  practiseAgain(): void;
}

const codePoints = (s: string): string[] => Array.from(s);

/**
 * What the client shows of a creative reply (Req 13.12, 13.13): control characters removed (a line break is
 * kept), cut to MAX_RECAP_CHARS code points, trimmed. Markup is not interpreted: the text is displayed as text.
 * It is never parsed, never stored in Lesson_State and never passed to a Checker, Interpreter or Voice_Event.
 */
export function cleanCreativeText(text: string): string {
  // eslint-disable-next-line no-control-regex
  const withoutControls = text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '');
  return codePoints(withoutControls).slice(0, MAX_RECAP_CHARS).join('').trim();
}

/** Labels for the request: at most RECAP_MAX_LABELS, each cut to RECAP_LABEL_MAX_CHARS code points. */
function requestLabels(labels: readonly string[]): string[] {
  return labels.slice(0, RECAP_MAX_LABELS).map((l) => codePoints(l).slice(0, RECAP_LABEL_MAX_CHARS).join(''));
}

/**
 * The recap flow (design.md, "Flow"). It is the only impure part of the recap: it holds the current text, one
 * request and its timer start, and reads time only from the injected Clock. It reads Lesson_State only through
 * `buildRecap` on a snapshot it is given, imports no Lesson_Engine code, and offers no way to change a lesson
 * (Req 14.1, 14.3). The Plain_Recap is shown before anything is sent (Req 12.5, 14.5).
 */
export function createRecapFlow(deps: RecapFlowDeps): RecapFlow {
  const listeners = new Set<() => void>();
  let phase: RecapPhase = 'Idle';
  let text = '';
  let creative = false;
  let beatBpm: number | null = null;
  let pending: LessonState | null = null; // lesson completed while Paused
  let request: { readonly id: string; readonly at: number } | null = null;
  let unsubscribe: (() => void) | null = null;

  const notify = (): void => listeners.forEach((l) => l());
  const stopListening = (): void => {
    unsubscribe?.();
    unsubscribe = null;
    request = null;
  };
  /** Back to the plain text: any failure, timeout or empty reply ends here, quietly (Req 13.6). */
  const giveUp = (): void => {
    stopListening();
    if (phase === 'Requesting') {
      phase = 'ShowingPlain';
      notify();
    }
  };

  function onMessage(message: RelayMessage): void {
    if (phase !== 'Requesting' || request === null) return; // late, duplicate, or after the panel closed
    const { id, at } = request;
    if (deps.clock.now() - at >= RECAP_TIMEOUT_MS) return giveUp();
    switch (message.type) {
      case 'recap_text': {
        if (message.id !== id) return;
        const cleaned = cleanCreativeText(message.text);
        if (cleaned.length === 0) return giveUp();
        stopListening();
        phase = 'ShowingCreative';
        text = cleaned;
        creative = true;
        notify();
        return;
      }
      case 'unavailable':
        // Only a recap-scoped message for this request. A voice-scoped one is about Nova Sonic, not the recap.
        if (message.scope === 'recap' && (message.id === undefined || message.id === id)) giveUp();
        return;
      case 'error':
        if (message.id === id) giveUp();
        return;
      default:
        return;
    }
  }

  function emit(snapshot: LessonState): void {
    if (phase !== 'Idle') return; // once per session
    pending = null;
    const recap: SessionRecap = buildRecap(snapshot, deps.manifest);
    const req = resolveRequest(recap, deps.generator, (m) => void diagnostic('recap', deps.appId, m));
    phase = 'ShowingPlain';
    text = req.plainText;
    creative = false;
    beatBpm = req.beatBpm ?? null;
    notify(); // the plain recap is on screen before anything goes to the network
    if (req.creativeStyle === undefined) return;
    const id = deps.newId();
    const at = deps.clock.now();
    request = { id, at };
    phase = 'Requesting'; // before the send, so a reply that arrives at once is accepted
    unsubscribe = deps.relay.onMessage(onMessage);
    const sent = deps.relay.send({
      v: 1,
      type: 'recap_request',
      id,
      coach: recap.coach,
      style: req.creativeStyle,
      language: deps.language ?? 'en-US',
      learned: requestLabels(recap.learned),
      practise: requestLabels(recap.practise),
    });
    if (!sent) {
      // The Relay is not reachable: the Plain_Recap stays, with no error that blocks the learner (Req 13.6).
      stopListening();
      phase = 'ShowingPlain';
      return;
    }
    notify();
  }

  return {
    view: () => ({ phase, text, creative, beatBpm }),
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
    tick() {
      if (phase === 'Requesting' && request !== null && deps.clock.now() - request.at >= RECAP_TIMEOUT_MS) giveUp();
    },
    close() {
      if (phase === 'Idle' || phase === 'Closed') return;
      stopListening();
      phase = 'Closed';
      notify();
    },
    practiseAgain() {
      if (phase === 'Idle' || phase === 'Closed') return;
      stopListening();
      phase = 'Closed';
      notify();
      deps.newSession();
    },
  };
}

import { audioChunkMessage, audioEndMessage, audioStartMessage } from '../voice/builders';
import { bytesToBase64 } from '../voice/audio';
import type { ClientMessage, RelayMessage, SpeechLanguage } from '../voice/events';
import { createChunker, createDownsampler, type Chunker, type Downsampler, type MicCapture, type MicSession } from '../voice/mic';
import type { SlotOutcome } from '../slots/router';
import type { Transcript } from '../types/transcript';
import { initialPtt, pttStep, type PttEffect, type PttInput, type PttState } from './pushToTalk';

export interface AnswerPushToTalkDeps {
  /** The microphone. The real one is `createBrowserMicCapture`; tests supply a fake. */
  readonly capture: MicCapture;
  /** Sends a message to the Relay. Returns false when the socket is not open. */
  readonly send: (message: ClientMessage) => boolean;
  readonly newId: () => string;
  readonly now: () => number;
  /** True when the gate is Active at start. */
  readonly initialActive: boolean;
  /**
   * Delivers a final Transcript. The caller binds this to the slot router (`deliverTranscript`), the only way a
   * Transcript reaches an App's Checker or Interpreter (Req 9.1). This client imports no judging code.
   */
  readonly deliver: (transcript: Transcript) => void | Pick<SlotOutcome, 'ignored'>;
  /** Shows the live preview "Hearing: …" in the Caption_Panel, or removes it with null (Req 6.11). */
  readonly showHearing: (text: string | null) => void;
}

export interface AnswerPushToTalk {
  state(): PttState;
  /** Called after every change of state. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Called with each message to show the learner, such as "I did not catch that, please try again." Returns an unsubscribe function. */
  onMessage(listener: (text: string) => void): () => void;
  /** The talk control was pressed with this language. The language is fixed for the capture (Req 6.7). */
  press(language: SpeechLanguage): void;
  release(): void;
  /** The learner accepted the microphone explanation. */
  allow(): void;
  decline(): void;
  dismiss(): void;
  /** The session gate is Active (true) or Paused, Calibrating or lost (false). */
  setGateActive(active: boolean): void;
  /** Call now and then (for example every 250 ms) so a long recording stops and a missing reply times out. */
  tick(): void;
  /** Every validated message from the Relay. Only transcripts and failures of this capture are used. */
  onRelayMessage(message: RelayMessage): void;
  dispose(): void;
}

interface Capture {
  readonly id: string;
  readonly language: SpeechLanguage;
  seq: number;
  down: Downsampler | null;
  rate: number;
  chunker: Chunker | null;
  session: MicSession | null;
  /** audio_start has been sent. */
  started: boolean;
  stopped: boolean;
}

/**
 * Push-to-talk for spoken answers (design.md, "Push_To_Talk client"). It connects the pure state machine of
 * `pttStep` to the microphone and the Relay: `audio_start` with `purpose: 'answer'` and the chosen language, audio
 * chunks of at most MIC_CHUNK_MS, then `audio_end`. It sends nothing until the microphone is open, and no audio
 * after `audio_end`. Audio is never kept: each chunk is sent as soon as it fills, and what is left is sent and
 * dropped at the end (Req 6.16). Text from the Relay only ever becomes a Transcript through the state machine,
 * and is handed to `deliver`; it never reaches a Checker from here.
 */
export function createAnswerPushToTalk(deps: AnswerPushToTalkDeps): AnswerPushToTalk {
  let state: PttState = initialPtt(deps.initialActive);
  let current: Capture | null = null;
  const stateListeners = new Set<() => void>();
  const messageListeners = new Set<(text: string) => void>();
  let disposed = false;

  function endCapture(c: Capture): void {
    if (c.stopped) return;
    c.stopped = true;
    if (current === c) current = null;
    const session = c.session;
    c.session = null;
    session?.close();
    if (c.started) {
      for (const chunk of c.chunker?.flush() ?? []) deps.send(audioChunkMessage(c.id, c.seq++, bytesToBase64(chunk)));
      deps.send(audioEndMessage(c.id));
    }
    // Nothing is kept: the buffers are dropped with the capture.
    c.down = null;
    c.chunker = null;
  }

  function startCapture(id: string, language: SpeechLanguage): void {
    const c: Capture = { id, language, seq: 0, down: null, rate: 0, chunker: createChunker(), session: null, started: false, stopped: false };
    current = c;
    deps.capture
      .open((samples, rate) => {
        if (c.stopped || !c.started || c.chunker === null) return;
        if (c.down === null || c.rate !== rate) {
          c.down = createDownsampler(rate);
          c.rate = rate;
        }
        for (const chunk of c.chunker.push(c.down.push(samples))) deps.send(audioChunkMessage(c.id, c.seq++, bytesToBase64(chunk)));
      })
      .then(
        (session) => {
          if (c.stopped || disposed) {
            // Released (or the gate stopped) before the microphone finished opening: send nothing at all.
            session.close();
            if (!disposed) feed({ kind: 'aborted', id: c.id });
            return;
          }
          c.session = session;
          c.started = true;
          if (!deps.send(audioStartMessage(c.id, 'answer', c.language))) {
            // The Relay is not reachable: stop now, and say so, rather than record into nothing.
            endCapture(c);
            feed({ kind: 'unavailable', id: c.id });
          }
        },
        (error: unknown) => {
          if (c.stopped && state.captureId !== c.id) return; // dropped already
          c.stopped = true;
          if (current === c) current = null;
          const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
          feed(name === 'NotAllowedError' || name === 'SecurityError' ? { kind: 'micDenied' } : { kind: 'micUnsupported' });
        },
      );
  }

  function run(effect: PttEffect): void {
    switch (effect.type) {
      case 'startCapture':
        startCapture(effect.id, effect.language);
        break;
      case 'stopCapture':
        if (current !== null && current.id === effect.id) endCapture(current);
        break;
      case 'showPartial':
        deps.showHearing(effect.text);
        break;
      case 'clearPartial':
        deps.showHearing(null);
        break;
      case 'deliver':
        deps.deliver(effect.transcript);
        break;
      case 'message':
        messageListeners.forEach((l) => l(effect.text));
        break;
    }
  }

  function feed(input: PttInput): void {
    const r = pttStep(state, input);
    const changed = r.state !== state;
    state = r.state;
    for (const e of r.effects) run(e);
    if (changed) stateListeners.forEach((l) => l());
  }

  return {
    state: () => state,
    subscribe(l) {
      stateListeners.add(l);
      return () => void stateListeners.delete(l);
    },
    onMessage(l) {
      messageListeners.add(l);
      return () => void messageListeners.delete(l);
    },
    press: (language) => feed({ kind: 'press', t: deps.now(), id: deps.newId(), language }),
    release: () => feed({ kind: 'release', t: deps.now() }),
    allow: () => feed({ kind: 'allow' }),
    decline: () => feed({ kind: 'decline' }),
    dismiss: () => feed({ kind: 'dismiss' }),
    setGateActive: (active) => feed({ kind: 'gate', active }),
    tick: () => feed({ kind: 'tick', t: deps.now() }),
    onRelayMessage(m) {
      switch (m.type) {
        case 'transcript':
          feed(m.final ? { kind: 'final', t: deps.now(), id: m.id, text: m.text } : { kind: 'partial', id: m.id, text: m.text });
          break;
        case 'unavailable':
          // Only a transcription failure, and only for this capture. A voice or recap outage is not ours.
          if (m.scope === 'transcribe') feed(m.id === undefined ? { kind: 'unavailable' } : { kind: 'unavailable', id: m.id });
          break;
        case 'error':
          if (m.id !== undefined) feed({ kind: 'unavailable', id: m.id });
          break;
        default:
          break;
      }
    },
    dispose() {
      disposed = true;
      if (current !== null) endCapture(current);
      stateListeners.clear();
      messageListeners.clear();
    },
  };
}

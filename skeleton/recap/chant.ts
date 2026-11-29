// "Chant with the coach" (G3): the learner asks, and the coach reads the recap text aloud while a simple beat plays. This controller joins the
// beat player and the read-aloud request. It starts nothing until `start()` is called from the learner's action, judges nothing, and never
// touches the lesson. If the voice or the sound is not there, the text and the visual beat still are (Req 11.7).
import { MAX_RECAP_CHARS } from '../constants';
import { recapSpeakMessage } from '../voice/builders';
import type { ClientMessage, CoachSkinId, RelayMessage } from '../voice/events';
import { textBeatLengthMs, validBpm } from './beat';
import type { BeatPlayer, BeatSound } from './beatPlayer';

/** The part of the voice link the chant uses. The recap's narrowed relay fits. */
export interface ChantLink {
  send(message: ClientMessage): boolean;
  onMessage(listener: (message: RelayMessage) => void): () => void;
}

export interface ChantDeps {
  readonly player: BeatPlayer;
  readonly link: ChantLink;
  readonly coach: CoachSkinId;
  /** The recap text that is on screen now, plain or creative. */
  readonly text: () => string;
  /** The tempo the App asked for, or null (no chant offered). */
  readonly bpm: () => number | null;
  /** True when the coach is in Voice mode with the voice on, so a reading would be heard. */
  readonly canSpeak: () => boolean;
  readonly newId: () => string;
}

/** What the voice is doing for this chant. `none`: no voice was asked for (off, or the Relay is not there). */
export type ChantVoice = 'none' | 'speaking' | 'done' | 'unavailable';

export interface ChantState {
  readonly phase: 'idle' | 'playing' | 'ended';
  readonly marker: number;
  readonly sound: BeatSound;
  readonly voice: ChantVoice;
  readonly bpm: number | null;
}

export interface Chant {
  /** The beat is on offer: the App asked for a valid tempo. */
  available(): boolean;
  /** From the learner's action only. Plays the beat and asks the coach to read the text. */
  start(): void;
  /** The stop control, closing the recap, or a pause. Safe at any time. */
  stop(): void;
  setMuted(muted: boolean): void;
  state(): ChantState;
  subscribe(listener: () => void): () => void;
  destroy(): void;
}

/** The text sent to be read: as shown, white space kept, cut to MAX_RECAP_CHARS code points. */
export function textToRead(text: string): string {
  return Array.from(text).slice(0, MAX_RECAP_CHARS).join('').trim();
}

export function createChant(deps: ChantDeps): Chant {
  const { player } = deps;
  let voice: ChantVoice = 'none';
  let speakId: string | null = null;
  let off: (() => void) | null = null;
  let ended = false;
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());

  const hear = (message: RelayMessage): void => {
    if (speakId === null) return;
    if (message.type === 'speech_end' && message.id === speakId) {
      voice = 'done';
      player.speechEnded();
    } else if ((message.type === 'unavailable' && message.scope === 'recap' && message.id === speakId) || (message.type === 'error' && message.id === speakId)) {
      voice = 'unavailable';
      player.plan(textBeatLengthMs(deps.text(), deps.bpm() ?? 90));
    } else return;
    notify();
  };

  const unlisten = (): void => {
    off?.();
    off = null;
  };

  const unsubscribePlayer = player.subscribe(() => {
    if (player.state().phase === 'stopped') {
      if (!ended) {
        ended = true;
        unlisten();
      }
    }
    notify();
  });

  return {
    available: () => validBpm(deps.bpm()) !== null,
    start() {
      const bpm = validBpm(deps.bpm());
      const text = textToRead(deps.text());
      if (bpm === null || text.length === 0 || player.state().phase === 'running') return;
      ended = false;
      voice = 'none';
      speakId = null;
      unlisten();
      // The beat first: it must start inside the learner's action so the browser lets it make sound.
      const speaking = deps.canSpeak();
      player.start(bpm, speaking ? null : textBeatLengthMs(text, bpm));
      if (speaking) {
        const id = deps.newId();
        off = deps.link.onMessage(hear);
        speakId = id;
        if (deps.link.send(recapSpeakMessage(id, deps.coach, text))) voice = 'speaking';
        else {
          // The Relay is not there: no voice, and the beat plays for the length of the text.
          unlisten();
          speakId = null;
          player.plan(textBeatLengthMs(text, bpm));
        }
      }
      notify();
    },
    stop() {
      player.stop();
    },
    setMuted(muted) {
      player.setMuted(muted);
    },
    state() {
      const s = player.state();
      return { phase: s.phase === 'running' ? 'playing' : s.phase === 'stopped' ? 'ended' : 'idle', marker: s.marker, sound: s.sound, voice, bpm: s.bpm };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    destroy() {
      player.stop();
      unlisten();
      unsubscribePlayer();
      listeners.clear();
    },
  };
}

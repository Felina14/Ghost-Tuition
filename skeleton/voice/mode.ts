import { FALLBACK_SWITCH_TIME_MS, RECONNECT_INTERVAL_MS } from '../constants';

export type VoiceMode = 'Connecting' | 'Voice' | 'TextOnly';

export interface VoiceModeState {
  readonly mode: VoiceMode;
  /** When the current mode was entered. */
  readonly since: number;
  /** When the last connection attempt started. */
  readonly lastAttemptAt: number;
  /** Sent events still waiting for an `ack`, with the time each was sent. */
  readonly pending: Readonly<Record<string, number>>;
  /** Voice toggle: when off, audio is discarded on arrival and captions continue (Req 27.5). */
  readonly voiceOn: boolean;
}

export type VoiceModeInput =
  | { readonly kind: 'ready' }
  | { readonly kind: 'socketClosed'; readonly t: number }
  | { readonly kind: 'socketError'; readonly t: number }
  | { readonly kind: 'unavailable'; readonly t: number }
  | { readonly kind: 'sent'; readonly t: number; readonly id: string }
  | { readonly kind: 'ack'; readonly id: string }
  | { readonly kind: 'tick'; readonly t: number }
  | { readonly kind: 'toggleVoice'; readonly on: boolean };

export type VoiceModeEffect = { readonly type: 'connect' } | { readonly type: 'closeSocket' };

export interface VoiceModeResult {
  readonly state: VoiceModeState;
  readonly effects: readonly VoiceModeEffect[];
}

/** Starts in Connecting. The caller opens the socket. */
export function startVoiceMode(t: number): VoiceModeState {
  return { mode: 'Connecting', since: t, lastAttemptAt: t, pending: {}, voiceOn: true };
}

/** Audio is played only in Voice mode with the toggle on. Otherwise chunks are discarded (Req 27.5). */
export function acceptsAudio(state: VoiceModeState): boolean {
  return state.mode === 'Voice' && state.voiceOn;
}

const none: readonly VoiceModeEffect[] = [];

function toTextOnly(state: VoiceModeState, t: number, close: boolean): VoiceModeResult {
  return { state: { ...state, mode: 'TextOnly', since: t, pending: {} }, effects: close ? [{ type: 'closeSocket' }] : none };
}

/**
 * Voice mode state machine (Req 21.6, 21.7, 21.9). Switches to TextOnly when the socket closes or
 * errors, when no `ack` arrives within FALLBACK_SWITCH_TIME_MS of a send (switch at that time, not
 * after), when a connection attempt hangs for that long, or on `unavailable`. While TextOnly it
 * starts a new connection attempt every RECONNECT_INTERVAL_MS, counted from the previous attempt.
 */
export function voiceModeStep(state: VoiceModeState, input: VoiceModeInput): VoiceModeResult {
  switch (input.kind) {
    case 'toggleVoice':
      return { state: { ...state, voiceOn: input.on }, effects: none };
    case 'ready':
      return state.mode === 'Connecting' ? { state: { ...state, mode: 'Voice', since: state.since, pending: {} }, effects: none } : { state, effects: none };
    case 'socketClosed':
    case 'socketError':
      return state.mode === 'TextOnly' ? { state, effects: none } : toTextOnly(state, input.t, false);
    case 'unavailable':
      return state.mode === 'TextOnly' ? { state, effects: none } : toTextOnly(state, input.t, true);
    case 'sent':
      return state.mode === 'Voice' ? { state: { ...state, pending: { ...state.pending, [input.id]: input.t } }, effects: none } : { state, effects: none };
    case 'ack': {
      if (!(input.id in state.pending)) return { state, effects: none };
      const { [input.id]: _acked, ...rest } = state.pending;
      return { state: { ...state, pending: rest }, effects: none };
    }
    case 'tick': {
      if (state.mode === 'Voice') {
        const overdue = Object.values(state.pending).some((sentAt) => input.t - sentAt >= FALLBACK_SWITCH_TIME_MS);
        return overdue ? toTextOnly(state, input.t, true) : { state, effects: none };
      }
      if (state.mode === 'Connecting') {
        return input.t - state.since >= FALLBACK_SWITCH_TIME_MS ? toTextOnly(state, input.t, true) : { state, effects: none };
      }
      if (input.t - state.lastAttemptAt >= RECONNECT_INTERVAL_MS) {
        return { state: { ...state, mode: 'Connecting', since: input.t, lastAttemptAt: input.t, pending: {} }, effects: [{ type: 'connect' }] };
      }
      return { state, effects: none };
    }
  }
}

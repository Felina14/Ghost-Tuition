import { PING_INTERVAL_MS } from '../constants';
import { diagnostic } from '../diagnostic';
/** The interval timers the client uses (the browser's, or a fake in tests). */
export interface TimerHost {
  setInterval(fn: () => void, ms: number): number;
  clearInterval(handle: number): void;
}
import { pingMessage } from './builders';
import { createVoiceCoach, type VoiceCoach } from './coach';
import type { ClientMessage, CoachSkinId, RelayMessage } from './events';
import type { VoiceMode } from './mode';
import { validateRelayMessage } from './validate';

/** The part of a WebSocket the client uses. Tests supply a fake. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

/** WebSocket.OPEN. */
export const SOCKET_OPEN = 1;

export interface VoiceClientDeps {
  /** The Relay's URL from the Vite env (public, never a secret), or null when none is configured. */
  readonly relayUrl: string | null;
  readonly createSocket: (url: string) => SocketLike;
  readonly now: () => number;
  readonly timers: TimerHost;
  readonly newId: () => string;
  /** Which coach speaks. Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  /** Random per page load (design.md, "Message schema"). */
  readonly clientId: string;
  /** The gate's Pause_Status, so a mistake is never spoken while Paused. */
  readonly isPaused: () => boolean;
  showCaption(text: string, source: 'local' | 'relay', meta?: { readonly utteranceId: string; readonly final: boolean }): void;
  showNote(text: string): void;
  onVoiceEventSent(): void;
  playAudio(message: Extract<RelayMessage, { type: 'audio' }>): void;
}

export interface VoiceClient {
  readonly coach: VoiceCoach;
  /** Sends a message if the socket is open. Used for microphone audio and the recap request. */
  send(message: ClientMessage): boolean;
  /**
   * Hears every message from the Relay that passed validation, after the coach has handled it. The recap uses it
   * for its reply. A listener that throws is reported and cannot stop the others or the coach. Returns an unsubscribe function.
   */
  onMessage(listener: (message: RelayMessage) => void): () => void;
  start(): void;
  stop(): void;
  mode(): VoiceMode;
}

/** How often a rejected-message diagnostic is allowed, so a misbehaving relay cannot flood the console. */
const MAX_DIAGNOSTICS = 5;

/**
 * The browser side of the voice link: a WebSocket to the Relay (`SocketLike`), the coach and the
 * timers. It holds no credentials and imports no AWS code (Req 21.2). Every incoming message is
 * checked by `validateRelayMessage`; a message that fails is ignored and never reaches the coach, the
 * lesson engine or any judging code. Text and audio from the Relay are display only (Req 20.5).
 */
export function createVoiceClient(deps: VoiceClientDeps): VoiceClient {
  let socket: SocketLike | null = null;
  let pingTimer: number | null = null;
  let tickTimer: number | null = null;
  let rejected = 0;
  let stopped = false;
  const messageListeners = new Set<(message: RelayMessage) => void>();

  const send = (message: ClientMessage): boolean => {
    if (!socket || socket.readyState !== SOCKET_OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  };

  function detach(s: SocketLike | null): void {
    if (!s) return;
    s.onopen = s.onmessage = s.onclose = s.onerror = null;
    try {
      s.close();
    } catch {
      // Closing an already closed socket is fine.
    }
  }

  const coach = createVoiceCoach({
    ...(deps.coach ? { coach: deps.coach } : {}),
    now: deps.now,
    send,
    connect: () => connect(),
    closeSocket: () => {
      detach(socket);
      socket = null;
    },
    newId: deps.newId,
    showCaption: deps.showCaption,
    showNote: deps.showNote,
    playAudio: deps.playAudio,
    onVoiceEventSent: deps.onVoiceEventSent,
  });

  function connect(): void {
    detach(socket);
    socket = null;
    if (stopped) return;
    if (!deps.relayUrl) {
      coach.socketError(); // no Relay configured: text-only, with local captions
      return;
    }
    let s: SocketLike;
    try {
      s = deps.createSocket(deps.relayUrl);
    } catch {
      coach.socketError();
      return;
    }
    socket = s;
    // Events from a socket that has been replaced are ignored.
    s.onopen = () => {
      if (socket === s) coach.socketOpened(deps.clientId);
    };
    s.onmessage = (event) => {
      if (socket !== s) return;
      const checked = validateRelayMessage(event.data);
      if (!checked.ok) {
        if (rejected++ < MAX_DIAGNOSTICS) diagnostic('voice', 'relay', `ignored a message: ${checked.reason}`);
        return;
      }
      coach.onRelayMessage(checked.message, deps.isPaused());
      for (const listener of [...messageListeners]) {
        try {
          listener(checked.message);
        } catch (error) {
          diagnostic('voice', 'relay', `a message listener threw: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    };
    s.onclose = () => {
      if (socket === s) coach.socketClosed();
    };
    s.onerror = () => {
      if (socket === s) coach.socketError();
    };
  }

  return {
    coach,
    send,
    onMessage(listener) {
      messageListeners.add(listener);
      return () => void messageListeners.delete(listener);
    },
    mode: () => coach.mode(),
    start() {
      stopped = false;
      connect();
      pingTimer = deps.timers.setInterval(() => void send(pingMessage(deps.now())), PING_INTERVAL_MS);
      tickTimer = deps.timers.setInterval(() => coach.tick(), 250);
    },
    stop() {
      stopped = true;
      if (pingTimer !== null) deps.timers.clearInterval(pingTimer);
      if (tickTimer !== null) deps.timers.clearInterval(tickTimer);
      pingTimer = tickTimer = null;
      detach(socket);
      socket = null;
    },
  };
}

/** The Relay URL from Vite env values, or null. Only `ws://` and `wss://` URLs are accepted. */
export function resolveRelayUrl(env: Readonly<Record<string, unknown>>): string | null {
  const v = env['VITE_VOICE_RELAY_URL'];
  if (typeof v !== 'string') return null;
  const url = v.trim();
  return /^wss?:\/\/[^\s]+$/.test(url) ? url : null;
}

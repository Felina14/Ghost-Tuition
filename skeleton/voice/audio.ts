import { SPEECH_SAMPLE_RATE } from '../constants';
import { diagnostic } from '../diagnostic';
import type { RelayMessage } from './events';

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 16-bit little-endian PCM to floats in [-1, 1). A trailing odd byte is dropped. */
export function pcm16leToFloat32(bytes: Uint8Array): Float32Array {
  const n = bytes.length >> 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}

/**
 * Floats to 16-bit little-endian PCM, clamped to [-1, 1]. The scale is 32768 in both directions, the same as
 * `pcm16leToFloat32`, so a round trip is within one 16-bit step for every input; +1 clamps to 32767.
 */
export function float32ToPcm16le(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] as number));
    view.setInt16(i * 2, Math.min(32767, Math.round(s * 32768)), true);
  }
  return out;
}

export interface AudioBufferLike {
  copyToChannel(data: Float32Array, channel: number): void;
  readonly duration: number;
}
export interface AudioSourceLike {
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
  connect(destination: unknown): void;
  start(when: number): void;
  stop(): void;
}
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly state: string;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioSourceLike;
  resume(): Promise<void>;
}

export interface AudioOutput {
  /** Schedules one chunk of speech right after the one before it. */
  play(message: Extract<RelayMessage, { type: 'audio' }>): void;
  /** Stops everything that is scheduled or playing, for example when the voice toggle goes off. */
  flush(): void;
}

/** A little lead so the first chunk of an utterance is never scheduled in the past. */
const LEAD_SECONDS = 0.03;

/**
 * Plays the Relay's 24 kHz mono speech by scheduling `AudioBufferSource` nodes back to back
 * (design.md, "Voice coach"). The audio context is created on first use, which is after the learner
 * has used the page, so browsers allow it to start. Bad chunks are skipped.
 */
export function createAudioOutput(createContext: () => AudioContextLike): AudioOutput {
  let ctx: AudioContextLike | null = null;
  let playHead = 0;
  const live = new Set<AudioSourceLike>();
  let warned = false;

  return {
    play(message) {
      try {
        ctx ??= createContext();
        if (ctx.state === 'suspended') void ctx.resume();
        const samples = pcm16leToFloat32(base64ToBytes(message.data));
        if (samples.length === 0) return;
        const buffer = ctx.createBuffer(1, samples.length, SPEECH_SAMPLE_RATE);
        buffer.copyToChannel(samples, 0);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        const startAt = Math.max(ctx.currentTime + LEAD_SECONDS, playHead);
        playHead = startAt + samples.length / SPEECH_SAMPLE_RATE;
        live.add(source);
        source.onended = () => void live.delete(source);
        source.start(startAt);
      } catch (error) {
        if (!warned) {
          warned = true;
          diagnostic('voice', 'audio', `could not play a chunk: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    },
    flush() {
      for (const s of live) {
        try {
          s.onended = null;
          s.stop();
        } catch {
          // A source that has not started yet may refuse to stop.
        }
      }
      live.clear();
      playHead = 0;
    },
  };
}

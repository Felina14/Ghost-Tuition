import { CUE_GAIN, TONE_DUR_MAX_MS, TONE_DUR_MIN_MS, TONE_FREQ_MAX_HZ, TONE_FREQ_MIN_HZ } from '../constants';
import { diagnostic } from '../diagnostic';
import { CUE_TONES } from './cues';
import type { CueTone, SoundCueName } from './cues';

interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
}
interface NodeLike {
  connect(destination: unknown): unknown;
}
/** The part of an AudioContext the cues use. A real `AudioContext` fits. */
export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): NodeLike & { readonly gain: ParamLike };
  createOscillator(): NodeLike & { type: string; readonly frequency: { value: number }; start(when?: number): void; stop(when?: number): void };
}

export interface SoundOutput {
  /** Plays a cue. Does nothing while sound is off, and never throws: a missing or blocked audio context is silence. */
  play(name: SoundCueName): void;
  /**
   * Plays one soft tone of the given pitch and length, for an App whose sounds are not one of the five cues. The frequency and the length are held inside
   * `TONE_FREQ_MIN_HZ`..`TONE_FREQ_MAX_HZ` and `TONE_DUR_MIN_MS`..`TONE_DUR_MAX_MS` (a value that is not a number is held to the lowest). Same rules as `play`.
   */
  playTone(freqHz: number, durMs: number): void;
  /** Turns sound on or off. Off by default, so nothing is heard until the learner or the page's sound setting asks for it. */
  setEnabled(on: boolean): void;
  enabled(): boolean;
  /** Releases the audio context. */
  close(): void;
}

export interface SoundOutputDeps {
  /** Makes the audio context. Called on the first `play` while sound is on, so it is made after the learner has acted, not on page load. Tests replace it. */
  readonly makeContext?: () => AudioContextLike;
}

/** Seconds of attack and release on each tone, so a tone never clicks. */
const EDGE_SEC = 0.01;

const clamp = (v: number, min: number, max: number): number => (Number.isNaN(v) ? min : Math.min(max, Math.max(min, v)));

/** The tone for a pitch and a length asked for by an App: both held inside the named limits. Pure and total. */
export function toneFor(freqHz: number, durMs: number): CueTone {
  return { freqHz: clamp(Number(freqHz), TONE_FREQ_MIN_HZ, TONE_FREQ_MAX_HZ), durMs: clamp(Number(durMs), TONE_DUR_MIN_MS, TONE_DUR_MAX_MS) };
}

function defaultContext(): AudioContextLike {
  const Ctor = (globalThis as unknown as { AudioContext?: new () => AudioContextLike }).AudioContext;
  if (!Ctor) throw new Error('no audio available');
  return new Ctor();
}

/**
 * Plays the sound cues with Web Audio, with no audio files (Req 4.7). Sound is off until `setEnabled(true)`. The audio context
 * is made lazily on the first `play`, through `makeContext`, which a browser only allows after the learner has acted on the
 * page. If it cannot be made or stays suspended, the cue is silent and the next `play` tries again. Every cue also has a
 * caption (see `cueCaption`), so nothing depends on hearing.
 */
export function createSoundOutput(deps: SoundOutputDeps = {}): SoundOutput {
  const make = deps.makeContext ?? defaultContext;
  let on = false;
  let ctx: AudioContextLike | null = null;

  const schedule = (c: AudioContextLike, tone: CueTone): void => {
    const at = c.currentTime;
    const end = at + tone.durMs / 1000;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = tone.freqHz;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(CUE_GAIN, at + Math.min(EDGE_SEC, tone.durMs / 2000));
    env.gain.linearRampToValueAtTime(0, end);
    osc.connect(env);
    env.connect(c.destination);
    osc.start(at);
    osc.stop(end + EDGE_SEC);
  };

  const release = (): void => {
    const c = ctx;
    ctx = null;
    if (c) void Promise.resolve(c.close()).catch(() => undefined);
  };

  const playOne = (tone: CueTone, label: string): void => {
    if (!on) return;
    try {
      if (!ctx) ctx = make();
      const c = ctx;
      if (c.state === 'running') schedule(c, tone);
      else {
        // A suspended context (the browser's autoplay rule) needs `resume`; this cue is dropped, the next one plays if it worked.
        void Promise.resolve(c.resume()).then(
          () => undefined,
          () => release(),
        );
      }
    } catch (error) {
      diagnostic('sound', label, `silent: ${error instanceof Error ? error.message : String(error)}`);
      release();
    }
  };

  return {
    play(name) {
      playOne(CUE_TONES[name], name);
    },
    playTone(freqHz, durMs) {
      playOne(toneFor(freqHz, durMs), 'tone');
    },
    setEnabled(next) {
      on = next;
      if (!next) release();
    },
    enabled: () => on,
    close() {
      on = false;
      release();
    },
  };
}

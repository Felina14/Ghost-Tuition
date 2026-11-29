// The beat player (G3). It starts only on the learner's action, fades in, stops on request, and falls back to a silent visual beat when audio
// cannot start. Sound goes through the thin `BeatAudio` interface and time through the injected `now`, so tests need no audio and no real clock.
// It judges nothing and never touches the lesson.
import { BEAT_LOOKAHEAD_MS, BEAT_TICK_INTERVAL_MS } from '../constants';
import { beatEvents, beatShouldStop, markerAt, toneGain } from './beat';

/** The sound side of the beat. The real one is Web Audio (`webBeatAudio.ts`); tests supply a fake. */
export interface BeatAudio {
  /**
   * Prepares the sound. It is called inside the learner's action (the browser only lets a page make sound after one) and resolves to true when sound
   * can play, false when it cannot (blocked, no output).
   */
  start(): Promise<boolean>;
  /** Seconds on the audio clock. */
  now(): number;
  /** Plays a short tone at `atSec` on the audio clock, `durMs` long, at `gain` (0 to 1). */
  tone(atSec: number, freqHz: number, durMs: number, gain: number): void;
  /** Silences the beat at once (true) or lets it sound (false). Tones already scheduled are included. */
  setMuted(muted: boolean): void;
  /** Silences everything and releases the audio. Safe to call more than once. */
  stop(): void;
}

export interface BeatTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface BeatPlayerDeps {
  /** Null when this browser has no Web Audio: the beat is then visual only. */
  readonly audio: BeatAudio | null;
  readonly timers: BeatTimers;
  /** Milliseconds, any base. */
  readonly now: () => number;
}

/** `unavailable`: sound could not start, the visual beat plays alone. `muted`: the learner turned the sound off. */
export type BeatSound = 'starting' | 'on' | 'muted' | 'unavailable';

export interface BeatState {
  readonly phase: 'idle' | 'running' | 'stopped';
  /** The marker (0 to BEAT_MARKERS - 1) of the beat that is on. */
  readonly marker: number;
  readonly sound: BeatSound;
  readonly bpm: number | null;
}

export interface BeatPlayer {
  /** Starts the beat. Call it from the learner's action. `plannedMs` is the length of a beat with no voice, or null while a voice will say when it ends. */
  start(bpm: number, plannedMs: number | null): void;
  /** The voice has finished: the beat ends one beat later. */
  speechEnded(): void;
  /** The voice will not come: the beat plays for `ms` and ends. */
  plan(ms: number): void;
  setMuted(muted: boolean): void;
  /** Stops the beat (the stop control, closing the recap, a pause). Safe at any time. */
  stop(): void;
  state(): BeatState;
  subscribe(listener: () => void): () => void;
}

export function createBeatPlayer(deps: BeatPlayerDeps): BeatPlayer {
  let phase: BeatState['phase'] = 'idle';
  let bpm: number | null = null;
  let marker = 0;
  let sound: BeatSound = 'starting';
  let muted = false;
  let beganAt = 0;
  let scheduledUntil = 0;
  let audioOrigin: number | null = null; // the audio-clock second that is the beat's time zero
  let handle: unknown = null;
  let stopRequested = false;
  let speechEndedAt: number | null = null;
  let planned: number | null = null;
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());

  const elapsed = (): number => deps.now() - beganAt;

  function finish(): void {
    if (phase !== 'running') return;
    if (handle !== null) deps.timers.clearInterval(handle);
    handle = null;
    phase = 'stopped';
    try {
      deps.audio?.stop();
    } catch {
      // Silence is the goal; a failing stop leaves nothing to do.
    }
    notify();
  }

  function tick(): void {
    if (phase !== 'running' || bpm === null) return;
    const t = elapsed();
    if (beatShouldStop({ elapsedMs: t, bpm, stopRequested, speechEndedAtMs: speechEndedAt, plannedMs: planned })) return finish();
    // While the audio is still starting nothing is scheduled and the window does not move on, so the sounds that fall in it are not lost when it is ready.
    if (sound === 'starting') {
      const m = markerAt(bpm, t);
      if (m !== marker) {
        marker = m;
        notify();
      }
      return;
    }
    const upTo = t + BEAT_LOOKAHEAD_MS;
    if (audioOrigin !== null && sound === 'on' && deps.audio) {
      for (const e of beatEvents(bpm, scheduledUntil, upTo)) {
        if (e.timeMs < t) continue; // a tone already in the past is not played late
        deps.audio.tone(audioOrigin + e.timeMs / 1000, e.freqHz, e.durMs, toneGain(e));
      }
    }
    scheduledUntil = upTo;
    const m = markerAt(bpm, t);
    if (m !== marker) {
      marker = m;
      notify();
    }
  }

  return {
    start(newBpm, plannedMs) {
      if (phase === 'running') return;
      phase = 'running';
      bpm = newBpm;
      marker = 0;
      muted = false;
      stopRequested = false;
      speechEndedAt = null;
      planned = plannedMs;
      beganAt = deps.now();
      scheduledUntil = 0;
      audioOrigin = null;
      sound = deps.audio ? 'starting' : 'unavailable';
      if (deps.audio) {
        const audio = deps.audio;
        let started: Promise<boolean>;
        try {
          started = audio.start();
        } catch {
          started = Promise.resolve(false);
        }
        void started.then(
          (ok) => {
            if (phase !== 'running') {
              audio.stop();
              return;
            }
            if (ok) {
              audioOrigin = audio.now() - elapsed() / 1000;
              sound = muted ? 'muted' : 'on';
              audio.setMuted(muted);
            } else sound = 'unavailable';
            notify();
          },
          () => {
            if (phase === 'running') {
              sound = 'unavailable';
              notify();
            }
          },
        );
      }
      handle = deps.timers.setInterval(tick, BEAT_TICK_INTERVAL_MS);
      notify();
    },
    speechEnded() {
      if (phase === 'running' && speechEndedAt === null) speechEndedAt = elapsed();
    },
    plan(ms) {
      if (phase === 'running' && planned === null) planned = Math.max(ms, elapsed());
    },
    setMuted(m) {
      muted = m;
      if (phase !== 'running') return;
      if (sound === 'on' || sound === 'muted') {
        sound = m ? 'muted' : 'on';
        deps.audio?.setMuted(m);
      }
      notify();
    },
    stop() {
      if (phase !== 'running') return;
      stopRequested = true;
      finish();
    },
    state: () => ({ phase, marker, sound: sound === 'on' && muted ? 'muted' : sound, bpm }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

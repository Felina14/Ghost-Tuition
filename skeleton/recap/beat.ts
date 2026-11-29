// The beat under a recap (G3): a fixed, simple pattern. Pure and deterministic: no clock, no random, no audio. Every time is "milliseconds
// since the beat began", given by the caller. The player (`beatPlayer.ts`) turns these into sound and into the visual marker.
import {
  BEAT_FADE_IN_MS,
  BEAT_MARKERS,
  BEAT_MAX_BPM,
  BEAT_MAX_GAIN,
  BEAT_MAX_MS,
  BEAT_MIN_BPM,
  BEAT_PULSE_HZ,
  BEAT_PULSE_MS,
  BEAT_TEXT_MS_PER_CHAR,
  BEAT_TICK_GAIN_FRAC,
  BEAT_TICK_HZ,
  BEAT_TICK_MS,
} from '../constants';

/** A tempo the Skeleton will play, or null. Anything that is not a finite number from BEAT_MIN_BPM to BEAT_MAX_BPM is not a tempo. */
export function validBpm(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= BEAT_MIN_BPM && value <= BEAT_MAX_BPM ? value : null;
}

/** Milliseconds from one beat to the next. */
export function beatMs(bpm: number): number {
  return 60_000 / bpm;
}

export interface BeatEvent {
  /** `pulse` is the steady low beat, `tick` the lighter one halfway between two pulses. */
  readonly kind: 'pulse' | 'tick';
  /** Milliseconds since the beat began. */
  readonly timeMs: number;
  /** 0 to BEAT_MARKERS - 1: the marker of the beat this sound belongs to. */
  readonly marker: number;
  readonly freqHz: number;
  readonly durMs: number;
  /** Full-scale gain of the sound before the fade-in and the master cap. */
  readonly level: number;
}

/**
 * The sounds with `fromMs <= time < toMs`, in order of time. Beat k (k = 0, 1, 2, ...) has a pulse at k beats and a tick half a beat later.
 * Times are strictly increasing, because the pulse and the tick of one beat are half a beat apart and the next pulse is half a beat after that.
 */
export function beatEvents(bpm: number, fromMs: number, toMs: number): BeatEvent[] {
  const step = beatMs(bpm);
  const out: BeatEvent[] = [];
  if (!(toMs > fromMs) || !Number.isFinite(step) || step <= 0) return out;
  const first = Math.max(0, Math.floor(fromMs / step) - 1);
  for (let k = first; k * step < toMs; k++) {
    const marker = k % BEAT_MARKERS;
    const pulse: BeatEvent = { kind: 'pulse', timeMs: k * step, marker, freqHz: BEAT_PULSE_HZ, durMs: BEAT_PULSE_MS, level: 1 };
    const tick: BeatEvent = { kind: 'tick', timeMs: k * step + step / 2, marker, freqHz: BEAT_TICK_HZ, durMs: BEAT_TICK_MS, level: BEAT_TICK_GAIN_FRAC };
    for (const e of [pulse, tick]) if (e.timeMs >= fromMs && e.timeMs < toMs) out.push(e);
  }
  return out;
}

/** The marker (0 to BEAT_MARKERS - 1) of the beat that is on at `elapsedMs`. Before the start and for a bad time it is the first marker. */
export function markerAt(bpm: number, elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.floor(elapsedMs / beatMs(bpm)) % BEAT_MARKERS;
}

/** The fade-in factor at `elapsedMs`: 0 at the start, rising in a straight line to 1 at BEAT_FADE_IN_MS, and 1 after. Never outside 0 to 1. */
export function fadeFactor(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(1, elapsedMs / BEAT_FADE_IN_MS);
}

/** The gain a sound is played at: its level, the fade-in at its time, and the master cap. Always from 0 to BEAT_MAX_GAIN. */
export function toneGain(event: BeatEvent): number {
  return Math.min(BEAT_MAX_GAIN, Math.max(0, event.level * fadeFactor(event.timeMs) * BEAT_MAX_GAIN));
}

/** How long a beat with no voice under it plays: the text at a reading pace, never longer than BEAT_MAX_MS and never shorter than one bar. */
export function textBeatLengthMs(text: string, bpm: number): number {
  const reading = Array.from(text).length * BEAT_TEXT_MS_PER_CHAR;
  return Math.min(BEAT_MAX_MS, Math.max(beatMs(bpm) * BEAT_MARKERS, reading));
}

export interface StopInput {
  readonly elapsedMs: number;
  readonly bpm: number;
  /** The learner pressed the control, closed the recap, or the lesson was paused. */
  readonly stopRequested: boolean;
  /** When the voice finished, or null while it is still going (or when there is no voice and `plannedMs` is used). */
  readonly speechEndedAtMs: number | null;
  /** The length planned for a beat with no voice, or null while a voice is expected. */
  readonly plannedMs: number | null;
}

/**
 * Whether the beat should end now. Yes when it was asked to stop; when the voice ended and one more beat has played; when the planned length
 * of a beat with no voice is over; and always at BEAT_MAX_MS.
 */
export function beatShouldStop(input: StopInput): boolean {
  if (input.stopRequested) return true;
  if (!(input.elapsedMs < BEAT_MAX_MS)) return true;
  if (input.speechEndedAtMs !== null && input.elapsedMs >= input.speechEndedAtMs + beatMs(input.bpm)) return true;
  if (input.plannedMs !== null && input.elapsedMs >= input.plannedMs) return true;
  return false;
}

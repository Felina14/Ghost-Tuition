import { DEGRADED_CAMERA_HEIGHT, DEGRADED_CAMERA_WIDTH, FPS_DEGRADE_HOLD_MS, FPS_DEGRADE_THRESHOLD, FPS_WINDOW_MS } from '../constants';

/** Frames with timestamps t in (end - windowMs, end]. */
export function countInWindow(timestamps: readonly number[], end: number, windowMs: number): number {
  let n = 0;
  for (const t of timestamps) if (t > end - windowMs && t <= end) n++;
  return n;
}

/**
 * The lowest frame rate over every sliding window of `windowMs` that lies fully inside the run
 * (Req 1.3). Returns null when the run is shorter than one window. The count only changes when a
 * frame enters or leaves the window, so it is enough to test the moments just before each frame
 * arrives and the moments each frame leaves.
 */
export function minFpsOverRun(timestamps: readonly number[], windowMs: number = FPS_WINDOW_MS): number | null {
  if (timestamps.length === 0) return null;
  const first = timestamps[0] as number;
  const last = timestamps[timestamps.length - 1] as number;
  const lo = first + windowMs;
  if (last < lo) return null;
  const eps = 1e-9;
  const ends = new Set<number>([lo, last]);
  for (const t of timestamps) {
    for (const e of [t - eps, t + windowMs]) if (e >= lo && e <= last) ends.add(e);
  }
  let min = Infinity;
  for (const e of ends) min = Math.min(min, countInWindow(timestamps, e, windowMs));
  return min / (windowMs / 1000);
}

/** Rolling meter state. Immutable. */
export interface FpsMeter {
  /** Timestamps inside the last window. */
  readonly recent: readonly number[];
  /** First frame since the meter was created or reset, or null. */
  readonly first: number | null;
}

export const EMPTY_METER: FpsMeter = { recent: [], first: null };

export function recordFrame(meter: FpsMeter, t: number, windowMs: number = FPS_WINDOW_MS): FpsMeter {
  return { recent: [...meter.recent.filter((x) => x > t - windowMs), t], first: meter.first ?? t };
}

/**
 * Frames per second over the last window, or null until a full window has been observed, so the
 * start-up period (model loading) never looks like a slow run.
 */
export function currentFps(meter: FpsMeter, now: number, windowMs: number = FPS_WINDOW_MS): number | null {
  if (meter.first === null || now - meter.first < windowMs) return null;
  return countInWindow(meter.recent, now, windowMs) / (windowMs / 1000);
}

export type DegradeAction =
  | { readonly type: 'reduce-resolution'; readonly width: number; readonly height: number }
  | { readonly type: 'face-every-second-frame' };

export interface LadderState {
  /** 0 = full quality, 1 = reduced resolution, 2 = face on every second frame. Only ever increases. */
  readonly rung: 0 | 1 | 2;
  /** When the rate first dropped below the threshold in the current dip, or null. */
  readonly belowSince: number | null;
}

export const INITIAL_LADDER: LadderState = { rung: 0, belowSince: null };

export interface LadderResult {
  readonly state: LadderState;
  /** Set when the Tracker must step down. The caller then resets the FPS meter so the next decision uses fresh data. */
  readonly action?: DegradeAction;
}

/**
 * Degradation ladder (design.md). Steps down one rung when the rate stays below
 * FPS_DEGRADE_THRESHOLD for FPS_DEGRADE_HOLD_MS, and never steps back up. Rung 2 exists only when
 * `face` is declared. A null rate (not enough data) ends the current dip.
 */
export function ladderStep(state: LadderState, t: number, fps: number | null, faceDeclared: boolean): LadderResult {
  const maxRung = faceDeclared ? 2 : 1;
  if (state.rung >= maxRung) return { state: { ...state, belowSince: null } };
  if (fps === null || !(fps < FPS_DEGRADE_THRESHOLD)) return { state: { ...state, belowSince: null } };
  const belowSince = state.belowSince ?? t;
  if (t - belowSince < FPS_DEGRADE_HOLD_MS) return { state: { ...state, belowSince } };
  if (state.rung === 0) {
    return { state: { rung: 1, belowSince: null }, action: { type: 'reduce-resolution', width: DEGRADED_CAMERA_WIDTH, height: DEGRADED_CAMERA_HEIGHT } };
  }
  return { state: { rung: 2, belowSince: null }, action: { type: 'face-every-second-frame' } };
}

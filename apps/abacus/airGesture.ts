// Air gesture detection (design.md "Air gesture detection", Req 3). Pure: all timing comes from the frame times.
// The FINGER is decided from the wrist-relative (normalised) fingertips, so a whole-hand swing adds no displacement.
// The ROD, BEAD and DIRECTION are decided from raw image coordinates.
import { HAND_WRIST } from '../../skeleton/index';
import type { Landmark, Point3 } from '../../skeleton/index';
import {
  ATTEMPT_HOLD_MS,
  BEAD_PITCH_AIR,
  DIRECTION_MIN_TRAVEL,
  FINGER_DOMINANCE_MARGIN,
  FINGER_MOVE_MIN,
  GESTURE_SETTLE_MS,
  GESTURE_START_MOVE,
  GESTURE_TIMEOUT_MS,
  HOLD_STILL_EPS,
  REST_STEP_EPS,
  TIP_INDEX,
  TIP_OTHERS,
  TIP_THUMB,
} from './constants';
import { isUpperRegionRaw, rodAtRaw } from './layout';
import type { AirBaseline, AirGesture, AirState, BeadMove, Finger, Tip3 } from './types';

/** MediaPipe hand landmarks per hand. */
const HAND_LANDMARKS = 21;
/** Landmark index of each tracked fingertip: thumb, index, middle, ring, pinky. */
const TIPS: readonly number[] = [TIP_THUMB, TIP_INDEX, ...TIP_OTHERS];
/** Most lower beads one push can move. */
const MAX_LOWER = 4;

/** One right-hand frame: time, the 21 wrist-relative landmarks and the 21 raw image landmarks. */
export interface AirInput {
  readonly t: number;
  readonly norm: readonly Point3[];
  readonly raw: readonly Landmark[];
}

export type AirEvent =
  /** A finished gesture with a clear finger, rod, bead, direction and count (the count is not yet cut to the beads available). */
  | { readonly type: 'move'; readonly move: BeadMove & { readonly finger: Finger } }
  /** Motion that did not show which finger moved. Uncertain, never a mistake (Req 3.3). */
  | { readonly type: 'ambiguous' }
  /** The hand was held still for `ATTEMPT_HOLD_MS` after at least one move (Req 7.4). */
  | { readonly type: 'hold' };

export function initialAir(): AirState {
  return { prev: null, baseline: null, gesture: null, hold: { sinceT: null, fired: false } };
}

interface Sample {
  readonly t: number;
  readonly norm: readonly Tip3[];
  readonly rawX: readonly number[];
  readonly rawY: readonly number[];
  readonly wrist: readonly [number, number];
}

const finite = (...v: number[]): boolean => v.every(Number.isFinite);

function sampleOf(input: AirInput): Sample | null {
  if (!Number.isFinite(input.t) || input.norm.length < HAND_LANDMARKS || input.raw.length < HAND_LANDMARKS) return null;
  const norm: Tip3[] = [];
  const rawX: number[] = [];
  const rawY: number[] = [];
  for (const i of TIPS) {
    const n = input.norm[i];
    const r = input.raw[i];
    if (!n || !r || !finite(n.x, n.y, n.z, r.x, r.y)) return null;
    norm.push([n.x, n.y, n.z]);
    rawX.push(r.x);
    rawY.push(r.y);
  }
  const w = input.raw[HAND_WRIST];
  if (!w || !finite(w.x, w.y)) return null;
  return { t: input.t, norm, rawX, rawY, wrist: [w.x, w.y] };
}

const dist = (a: Tip3, b: Tip3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const baselineOf = (s: Sample): AirBaseline => ({ norm: s.norm, rawX: s.rawX, rawY: s.rawY });

function open(base: AirBaseline, s: Sample, prevT: number): AirGesture {
  return {
    startT: prevT,
    lastT: s.t,
    startRawX: base.rawX,
    starts: base.norm,
    startRawY: base.rawY,
    peak: base.norm.map(() => 0),
    peakRawY: base.rawY,
    restSinceT: null,
  };
}

function track(g: AirGesture, s: Sample, atRest: boolean): AirGesture {
  const peak = [...g.peak];
  const peakRawY = [...g.peakRawY];
  s.norm.forEach((n, i) => {
    const d = dist(n, g.starts[i] as Tip3);
    if (d > (peak[i] as number)) {
      peak[i] = d;
      peakRawY[i] = s.rawY[i] as number;
    }
  });
  return { ...g, lastT: s.t, peak, peakRawY, restSinceT: atRest ? (g.restSinceT ?? s.t) : null };
}

/**
 * Turns a closed gesture into an event (design step 5). The finger is the one with the largest peak, provided the peak is at least
 * `FINGER_MOVE_MIN` and beats the next by `FINGER_DOMINANCE_MARGIN`; otherwise `ambiguous`. A travel under `DIRECTION_MIN_TRAVEL` gives no event.
 */
function decide(g: AirGesture): AirEvent | null {
  const others = g.peak.slice(2);
  const otherPeak = Math.max(...others);
  const otherTip = 2 + others.indexOf(otherPeak);
  const cands: ReadonlyArray<{ readonly finger: Finger; readonly tip: number; readonly disp: number }> = [
    { finger: 'thumb', tip: 0, disp: g.peak[0] as number },
    { finger: 'index', tip: 1, disp: g.peak[1] as number },
    { finger: 'other', tip: otherTip, disp: otherPeak },
  ];
  const sorted = [...cands].sort((a, b) => b.disp - a.disp);
  const best = sorted[0] as (typeof cands)[number];
  const second = sorted[1] as (typeof cands)[number];
  if (best.disp < FINGER_MOVE_MIN || best.disp - second.disp < FINGER_DOMINANCE_MARGIN) return { type: 'ambiguous' };
  const startY = g.startRawY[best.tip] as number;
  const travel = (g.peakRawY[best.tip] as number) - startY;
  if (Math.abs(travel) < DIRECTION_MIN_TRAVEL) return null;
  const upper = isUpperRegionRaw(startY);
  // Image y grows downward. Lower beads: up (travel < 0) is toward the beam, a Set. Upper bead: down (travel > 0) is toward the beam, a Set.
  const direction = upper ? (travel > 0 ? 'set' : 'remove') : travel < 0 ? 'set' : 'remove';
  const count = upper ? 1 : Math.min(MAX_LOWER, Math.max(1, Math.round(Math.abs(travel) / BEAD_PITCH_AIR)));
  // A start outside the guide, or too near the edge between two zones, belongs to no rod: no event, never a mistake (camera-mirror-fix).
  // The rod needs the fingertip's start inside the zone guide (x and y), the same area the learner is shown.
  const rod = rodAtRaw(g.startRawX[best.tip] as number, startY);
  if (rod === null) return null;
  return { type: 'move', move: { rod, bead: upper ? 'upper' : 'lower', direction, count, finger: best.finger } };
}

/**
 * Feeds one right-hand frame to the detector. `movesInAttempt` is how many moves the attempt has accepted so far (the hold needs one).
 * Frames that are not later than the previous one, or that hold a non-finite number, change nothing. At most one event per closed gesture.
 */
export function advance(air: AirState, input: AirInput, movesInAttempt: number): { readonly air: AirState; readonly events: readonly AirEvent[] } {
  const s = sampleOf(input);
  if (s === null || (air.prev !== null && s.t <= air.prev.t)) return { air, events: [] };
  const events: AirEvent[] = [];
  const prev = air.prev;
  const stepMax = prev === null ? 0 : Math.max(...s.norm.map((n, i) => dist(n, prev.norm[i] as Tip3)));
  const wristStep = prev === null ? 0 : Math.hypot(s.wrist[0] - prev.wrist[0], s.wrist[1] - prev.wrist[1]);
  const atRest = stepMax < REST_STEP_EPS;

  const wasOpen = air.gesture !== null;
  let baseline = air.baseline ?? baselineOf(s);
  let gesture = air.gesture;
  if (gesture === null) {
    if (atRest) baseline = baselineOf(s);
    else if (Math.max(...s.norm.map((n, i) => dist(n, baseline.norm[i] as Tip3))) >= GESTURE_START_MOVE) gesture = open(baseline, s, prev === null ? s.t : prev.t);
  }
  if (gesture !== null) {
    gesture = track(gesture, s, atRest);
    const settled = gesture.restSinceT !== null && s.t - gesture.restSinceT >= GESTURE_SETTLE_MS;
    if (settled || s.t - gesture.startT >= GESTURE_TIMEOUT_MS) {
      const ev = decide(gesture);
      if (ev !== null) events.push(ev);
      gesture = null;
      baseline = baselineOf(s);
    }
  }

  let hold = air.hold;
  if (wasOpen || gesture !== null || wristStep >= HOLD_STILL_EPS || movesInAttempt < 1) hold = { sinceT: null, fired: false };
  else if (!hold.fired) {
    const since = hold.sinceT ?? s.t;
    if (s.t - since >= ATTEMPT_HOLD_MS) {
      events.push({ type: 'hold' });
      hold = { sinceT: null, fired: true };
    } else hold = { sinceT: since, fired: false };
  }

  return { air: { prev: { t: s.t, norm: s.norm, wrist: s.wrist }, baseline, gesture, hold }, events };
}

// The chord Interpreter (design.md "Tap_Detector" and "Interpreter"; Req 3, 4, 8). It turns hand frames and key inputs into App_Events and nothing else:
// it judges nothing. Pure and deterministic: all timing comes from `input.t`, and it reads no clock, random source, DOM or Skeleton internal.
//
// Dots are a 6-bit mask: bit (d - 1) is dot d. The six fingers are the six dots: left index, middle, ring are dots 1, 2, 3 and right index, middle,
// ring are dots 4, 5, 6 (by the anatomical label of the hand, never by where it is drawn). Keys are the same dots (F D S J K L), so a chord made on
// keys, on the pad (which sends the same keys) or in the air gives the same event.
import type { AppEvent, Interpreter, InterpreterInput, Point3 } from '../../skeleton/index';
import { CHORD_MAX_MS, CHORD_RELEASE_MS, FINGER_JOINTS, FINGER_REST_REACH, GAP_FLAG_MS, MIN_HAND_LANDMARKS, TAP_DEBOUNCE_MS, TAP_DOWN_DEPTH, TAP_UP_DEPTH } from './constants';
import { DOTS, dotOfKey, fromMask, type Dot, type FingerName } from './patterns';

export const EVENT_TYPES = ['chord-complete', 'chord-discarded', 'repeat', 'hand-guide'] as const;
/** The key that asks to hear the prompt again. Declared in the manifest `keys`. */
export const REPEAT_KEY = 'r';
/** The key that asks to hear the hand guide. Declared in the manifest `keys`. */
export const HAND_GUIDE_KEY = 'h';

// ---- Tap_Detector ----------------------------------------------------------------------------------------------

export type FingerState = 'up' | 'down';

/** The state of one finger: its settled state, and the opposite state it has started to show (a candidate) with when and how many frames. */
export interface FingerTrack {
  readonly state: FingerState;
  readonly candidate: FingerState | null;
  readonly candidateSince: number;
  readonly candidateFrames: number;
}

export const FINGER_UP: FingerTrack = { state: 'up', candidate: null, candidateSince: 0, candidateFrames: 0 };

/**
 * How far a finger is bent, from 0 (straight) to 1, in the hand-normalised frame. The reach is the 2D distance between the fingertip and its knuckle (MCP),
 * so the depth does not change with translation or uniform scale. `null` when the hand has too few landmarks or a joint has a coordinate that is not a number.
 * The z coordinate is not read: the hand model's z is less reliable than x and y.
 */
export function tapDepth(hand: readonly Point3[], finger: FingerName): number | null {
  if (hand.length < MIN_HAND_LANDMARKS) return null;
  const joints = FINGER_JOINTS[finger];
  const tip = hand[joints.tip];
  const mcp = hand[joints.mcp];
  if (tip === undefined || mcp === undefined) return null;
  if (![tip.x, tip.y, mcp.x, mcp.y].every(Number.isFinite)) return null;
  const rest = FINGER_REST_REACH[finger];
  const reach = Math.hypot(tip.x - mcp.x, tip.y - mcp.y);
  const depth = (rest - reach) / rest;
  return Math.min(1, Math.max(0, depth));
}

/**
 * One frame of one finger. With hysteresis: at or above TAP_DOWN_DEPTH the wanted state is down, at or below TAP_UP_DEPTH it is up, and in between it is the
 * current state. A wanted state that differs from the settled one becomes the state only after two agreeing frames spanning at least TAP_DEBOUNCE_MS.
 */
export function fingerStep(track: FingerTrack, depth: number, t: number): FingerTrack {
  const wanted: FingerState = depth >= TAP_DOWN_DEPTH ? 'down' : depth <= TAP_UP_DEPTH ? 'up' : track.state;
  if (wanted === track.state) return track.candidate === null ? track : { ...track, candidate: null, candidateFrames: 0 };
  if (track.candidate !== wanted) return { ...track, candidate: wanted, candidateSince: t, candidateFrames: 1 };
  const frames = track.candidateFrames + 1;
  if (frames >= 2 && t - track.candidateSince >= TAP_DEBOUNCE_MS) return { state: wanted, candidate: null, candidateSince: 0, candidateFrames: 0 };
  return { ...track, candidateFrames: frames };
}

// ---- Interpreter state ----------------------------------------------------------------------------------------

/** An open chord. `dots` only grows. `airDots` are the dots an air finger contributed, so a chord made on keys alone is never flagged (Req 6.9). */
export interface Chord {
  readonly dots: number;
  readonly airDots: number;
  readonly startedAt: number;
  readonly flagged: boolean;
  /** When all dots were last seen up, while the chord waits for a late finger; null while any dot is down. */
  readonly allUpSince: number | null;
}

export interface BrailleState {
  /** Six finger tracks, dot 1 first. */
  readonly air: readonly FingerTrack[];
  /** Keys down, as a mask. */
  readonly keys: number;
  readonly chord: Chord | null;
  /** Time of the last frame used, for the gap rule. */
  readonly lastFrameT: number | null;
  /** After a discard, no chord opens until everything has been lifted. */
  readonly blocked: boolean;
  /** While blocked, since when all dots have been up (frames only). */
  readonly quietSince: number | null;
}

const bit = (dot: Dot): number => 1 << (dot - 1);
const FINGERS: readonly FingerName[] = ['index', 'middle', 'ring'];

const initialState = (): BrailleState => ({ air: DOTS.map(() => FINGER_UP), keys: 0, chord: null, lastFrameT: null, blocked: false, quietSince: null });

const airMaskOf = (air: readonly FingerTrack[]): number => air.reduce((m, f, i) => (f.state === 'down' ? m | (1 << i) : m), 0);

interface Out {
  readonly state: BrailleState;
  readonly events: readonly AppEvent[];
}

const complete = (chord: Chord): AppEvent => ({ type: 'chord-complete', payload: { dots: fromMask(chord.dots), flagged: chord.flagged } });
const discarded = (): AppEvent => ({ type: 'chord-discarded', payload: { reason: 'too-long' } });

/**
 * What happens after the finger and key state has changed at time `t`: open a chord, add dots, discard a chord held too long, and complete a chord whose dots are
 * all up (at once when `immediate` is set, the key-up path; otherwise after CHORD_RELEASE_MS of frames, so a finger that lands late can still join).
 */
function settle(s: BrailleState, t: number, immediate: boolean, fromFrame: boolean): Out {
  const airMask = airMaskOf(s.air);
  const merged = airMask | s.keys;
  let { chord, blocked, quietSince } = s;
  const events: AppEvent[] = [];
  let air = s.air;

  // A chord open longer than CHORD_MAX_MS is a hand resting down, not an answer (Req 3.10).
  if (chord !== null && t - chord.startedAt > CHORD_MAX_MS) {
    events.push(discarded());
    chord = null;
    // Block a new chord only while something is still down, so a hand resting on is not read again; a chord that was already all up is not blocked.
    blocked = merged !== 0;
    quietSince = blocked && fromFrame ? t : null;
    air = air.map(() => FINGER_UP);
    return { state: { ...s, air, chord, blocked, quietSince }, events };
  }

  if (blocked) {
    if (merged !== 0) quietSince = null;
    else if (!fromFrame) {
      blocked = false;
      quietSince = null;
    } else if (quietSince === null) quietSince = t;
    else if (t - quietSince >= CHORD_RELEASE_MS) {
      blocked = false;
      quietSince = null;
    }
    return { state: { ...s, chord, blocked, quietSince }, events };
  }

  if (chord === null) {
    if (merged !== 0) chord = { dots: merged, airDots: airMask, startedAt: t, flagged: false, allUpSince: null };
    return { state: { ...s, chord }, events };
  }

  // A chord is open: dots only grow, and a dot that lifts early is never removed (Req 3.6).
  const grown: Chord = { ...chord, dots: chord.dots | merged, airDots: chord.airDots | airMask };
  if (merged !== 0) return { state: { ...s, chord: { ...grown, allUpSince: null } }, events };
  if (immediate) {
    events.push(complete(grown));
    return { state: { ...s, chord: null }, events };
  }
  const since = grown.allUpSince ?? t;
  if (t - since >= CHORD_RELEASE_MS) {
    events.push(complete(grown));
    return { state: { ...s, chord: null }, events };
  }
  return { state: { ...s, chord: { ...grown, allUpSince: since } }, events };
}

function onFrame(s: BrailleState, input: Extract<InterpreterInput, { kind: 'frame' }>): Out {
  const frame = input.normalised;
  if (frame.mode !== 'hand') return { state: s, events: [] };
  const t = input.t;
  if (s.lastFrameT !== null && t < s.lastFrameT) return { state: s, events: [] }; // a frame out of order is ignored

  // Frames that were dropped inside a chord that air fingers took part in make the chord uncertain (Req 8.2). The host drops frames with a held,
  // overlapping or duplicate-label hand, so they show up here as a gap. A required hand missing from a delivered frame does the same.
  let chord = s.chord;
  if (chord !== null && chord.airDots !== 0 && !chord.flagged) {
    const gap = s.lastFrameT !== null && t - s.lastFrameT > GAP_FLAG_MS;
    const missing = frame.hands.left === undefined || frame.hands.right === undefined;
    if (gap || missing) chord = { ...chord, flagged: true };
  }

  const air = s.air.map((track, i) => {
    const hand = i < 3 ? frame.hands.left : frame.hands.right;
    const finger = FINGERS[i % 3] as FingerName;
    const depth = hand === undefined ? null : tapDepth(hand, finger);
    return depth === null ? track : fingerStep(track, depth, t);
  });
  return settle({ ...s, air, chord, lastFrameT: t }, t, false, true);
}

function onKeyDown(s: BrailleState, key: string, repeat: boolean, t: number): Out {
  const k = key.toLowerCase();
  if (k === REPEAT_KEY) return repeat ? { state: s, events: [] } : { state: s, events: [{ type: 'repeat', payload: {} }] };
  if (k === HAND_GUIDE_KEY) return repeat ? { state: s, events: [] } : { state: s, events: [{ type: 'hand-guide', payload: {} }] };
  const dot = dotOfKey(k);
  if (dot === null || repeat || (s.keys & bit(dot)) !== 0) return { state: s, events: [] }; // other keys, auto-repeat and a key already down change nothing
  return settle({ ...s, keys: s.keys | bit(dot) }, t, false, false);
}

function onKeyUp(s: BrailleState, key: string, t: number): Out {
  const dot = dotOfKey(key);
  if (dot === null || (s.keys & bit(dot)) === 0) return { state: s, events: [] };
  return settle({ ...s, keys: s.keys & ~bit(dot) }, t, true, false);
}

export const interpreter: Interpreter<BrailleState> = {
  eventTypes: EVENT_TYPES,
  initial: initialState,
  step(state, input): Out {
    switch (input.kind) {
      case 'frame':
        return onFrame(state, input);
      case 'key':
        return onKeyDown(state, input.key, input.repeat === true, input.t);
      case 'key-up':
        return onKeyUp(state, input.key, input.t);
      default:
        return { state, events: [] }; // strokes, transcripts and attempt ends are not inputs of this App
    }
  },
  inProgress: (state) => state.chord !== null,
  /** Drops an open chord with no event, lifts every finger and key, and forgets a block. A pause or resume starts a fresh attempt (Req 8.1, 8.4). */
  resetGesture: () => initialState(),
  committed: () => ({}),
  indicators(state) {
    const merged = airMaskOf(state.air) | state.keys;
    return Object.fromEntries(DOTS.map((d) => [`dot${d}`, (merged & bit(d)) !== 0]));
  },
};

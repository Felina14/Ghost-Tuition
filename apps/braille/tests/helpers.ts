// Test helpers for Air Braille (design.md "Testing Strategy"). Not shipped code. Frames are built from wanted finger depths: the landmarks are placed in the
// hand-normalised unit (wrist to middle knuckle is 1) so that each finger's reach equals the reach a wanted depth stands for, and the raw frame is derived from
// those points. The independent chord reference of the tests is built by construction (the generators know which fingers belong to which chord).
import type { AppEvent, HandFlags, Interpreter, InterpreterInput, Landmark, LandmarkFrame, NormalisedFrame, Point3, RequiredPartName } from '../../../skeleton/index';
import { FINGER_REST_REACH } from '../constants';
import type { BrailleState } from '../interpreter';
import { interpreter } from '../interpreter';
import { DOTS, fromMask, type Dot } from '../patterns';

/** 20 fps, the tracker's target rate. */
export const FRAME_MS = 50;
/** A depth well above TAP_DOWN_DEPTH, and a straight finger. */
export const DEPTH_DOWN = 0.6;
export const DEPTH_UP = 0;
const ASPECT = 4 / 3;
const RAW_PER_UNIT = 0.2;

export type Depths = readonly [number, number, number];

/** 21 hand-normalised landmarks (wrist at the origin, middle knuckle at (0, -1)) whose index, middle and ring reach match `depths`. */
export function handPoints(depths: Depths): Point3[] {
  const pts: Point3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const set = (i: number, x: number, y: number): void => {
    pts[i] = { x, y, z: 0 };
  };
  set(0, 0, 0);
  const fingers: readonly (readonly [keyof typeof FINGER_REST_REACH, number, number])[] = [
    ['index', 5, -0.3],
    ['middle', 9, 0],
    ['ring', 13, 0.3],
  ];
  fingers.forEach(([name, mcp, x], k) => {
    const reach = FINGER_REST_REACH[name] * (1 - (depths[k] as number));
    const y = mcp === 9 ? -1 : -0.95;
    set(mcp, x, y);
    set(mcp + 1, x, y - reach * 0.4);
    set(mcp + 2, x, y - reach * 0.7);
    set(mcp + 3, x, y - reach);
  });
  for (let i = 1; i <= 4; i++) set(i, -0.5 - 0.1 * i, -0.3 - 0.15 * i);
  for (let i = 17; i <= 20; i++) set(i, 0.6 + 0.03 * (i - 17), -0.8 - 0.1 * (i - 17));
  return pts;
}

const PARTS_OK = { detected: true, confidence: 1 } as const;
const PARTS: Record<RequiredPartName, { detected: boolean; confidence: number }> = { leftShoulder: PARTS_OK, rightShoulder: PARTS_OK, head: PARTS_OK, leftHand: PARTS_OK, rightHand: PARTS_OK };

export interface FrameOptions {
  readonly flags?: HandFlags;
  /** Mirror the picture: every x flips, the anatomical labels stay. */
  readonly mirror?: boolean;
  /** Exchange the two hands' labels. */
  readonly swapLabels?: boolean;
  /** Raw image position of the wrists, in image units. */
  readonly leftWrist?: readonly [number, number];
  readonly rightWrist?: readonly [number, number];
  /** Raw image units per palm length. */
  readonly scale?: number;
}

function rawOf(points: readonly Point3[], wrist: readonly [number, number], scale: number): Landmark[] {
  return points.map((p) => ({ x: wrist[0] + (p.x * scale) / ASPECT, y: wrist[1] + p.y * scale, z: p.z, visibility: 1 }));
}

/**
 * A frame input with the depths of the three fingers of each hand. `null` leaves that hand out of the frame. The raw frame is derived from the
 * normalised points, so the raw and normalised views describe the same hands.
 */
export function frame(t: number, left: Depths | null, right: Depths | null, o: FrameOptions = {}): Extract<InterpreterInput, { kind: 'frame' }> {
  const flip = (pts: Point3[]): Point3[] => (o.mirror === true ? pts.map((p) => ({ ...p, x: -p.x })) : pts);
  let l = left === null ? undefined : flip(handPoints(left));
  let r = right === null ? undefined : flip(handPoints(right));
  if (o.swapLabels === true) [l, r] = [r, l];
  const scale = o.scale ?? RAW_PER_UNIT;
  const rawHands = {
    ...(l ? { left: rawOf(l, o.leftWrist ?? [0.3, 0.7], scale) } : {}),
    ...(r ? { right: rawOf(r, o.rightWrist ?? [0.7, 0.7], scale) } : {}),
  };
  const hands = { ...(l ? { left: l } : {}), ...(r ? { right: r } : {}) };
  const raw: LandmarkFrame = { t, aspect: ASPECT, confidence: 1, lowConfidence: false, hands: rawHands, parts: PARTS, ...(o.flags ? { handFlags: o.flags } : {}) };
  const normalised: NormalisedFrame = { mode: 'hand', t, confidence: 1, hands, ...(o.flags ? { handFlags: o.flags } : {}) };
  return { kind: 'frame', t, normalised, raw };
}

/** The depths of both hands when the dots in `mask` are down (`DEPTH_DOWN`) and the others up. */
export function depthsOf(mask: number): { readonly left: Depths; readonly right: Depths } {
  const on = new Set<number>(fromMask(mask));
  const d = (dot: Dot): number => (on.has(dot) ? DEPTH_DOWN : DEPTH_UP);
  return { left: [d(1), d(2), d(3)], right: [d(4), d(5), d(6)] };
}

/** A frame with the dots of `mask` down. */
export function maskFrame(t: number, mask: number, o: FrameOptions = {}): Extract<InterpreterInput, { kind: 'frame' }> {
  const { left, right } = depthsOf(mask);
  return frame(t, left, right, o);
}

export const key = (t: number, k: string, repeat = false): InterpreterInput => ({ kind: 'key', t, key: k, ...(repeat ? { repeat: true as const } : {}) });
export const keyUp = (t: number, k: string): InterpreterInput => ({ kind: 'key-up', t, key: k });

export interface Emitted {
  /** Index of the input that produced the event. */
  readonly at: number;
  readonly event: AppEvent;
}

/** Runs inputs through an Interpreter from `state`, returning every event with the index of its input and the final state. */
export function run<S = BrailleState>(inputs: readonly InterpreterInput[], state?: S, it: Interpreter<S> = interpreter as unknown as Interpreter<S>): { readonly events: Emitted[]; readonly state: S } {
  let s = state ?? it.initial();
  const events: Emitted[] = [];
  inputs.forEach((input, at) => {
    const out = it.step(s, input);
    s = out.state;
    for (const event of out.events) events.push({ at, event });
  });
  return { events, state: s };
}

export const completes = (events: readonly Emitted[]): Emitted[] => events.filter((e) => e.event.type === 'chord-complete');
export const dotsOf = (e: Emitted): number[] => (e.event.payload['dots'] as number[]).slice();

/** One finger's span in a chord, in frames: down on [start, end). */
export interface FingerSpan {
  readonly dot: Dot;
  readonly start: number;
  readonly end: number;
}
/** A chord made in the air: the first finger spans all `length` frames and every other span lies inside, at least three frames long. */
export interface ChordSpec {
  readonly length: number;
  readonly spans: readonly FingerSpan[];
}

export const unionMask = (c: ChordSpec): number => c.spans.reduce((m, s) => m | (1 << (s.dot - 1)), 0);
export const unionDots = (c: ChordSpec): number[] => DOTS.filter((d) => c.spans.some((s) => s.dot === d));

export interface Rendered {
  readonly inputs: InterpreterInput[];
  /** For each chord, the index of its first frame and the index of its first frame with every finger up. */
  readonly starts: number[];
  readonly lifts: number[];
}

/** Frames of chords one after another, with `lead` rest frames before each chord and `tail` rest frames after the last. */
export function renderChords(chords: readonly ChordSpec[], lead = 3, tail = 8, options: FrameOptions = {}): Rendered {
  const inputs: InterpreterInput[] = [];
  const starts: number[] = [];
  const lifts: number[] = [];
  const push = (mask: number): void => {
    inputs.push(maskFrame(inputs.length * FRAME_MS, mask, options));
  };
  for (const chord of chords) {
    for (let i = 0; i < lead; i++) push(0);
    starts.push(inputs.length);
    for (let f = 0; f < chord.length; f++) {
      const mask = chord.spans.reduce((m, s) => (f >= s.start && f < s.end ? m | (1 << (s.dot - 1)) : m), 0);
      push(mask);
    }
    lifts.push(inputs.length);
  }
  for (let i = 0; i < tail; i++) push(0);
  return { inputs, starts, lifts };
}

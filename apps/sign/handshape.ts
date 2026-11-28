// The shape of the signing hand, as a small descriptor of finger lengths (design.md "Handshape descriptor", Req 4.7, 6.3).
// The descriptor is a set of ratios of distances inside the hand, so it does not change with the hand's position, its size or the body frame's unit.
// A frame counts only when that hand was clearly visible (not held, not overlapping, no duplicate label): occluded frames never decide a handshape.
import { HAND_MIDDLE_MCP, HAND_WRIST, UNCERTAIN_MARGIN, isFeatureVisible, visibleFrames } from '../../skeleton/index';
import type { FeatureSpec, NormalisedFrame, Point3 } from '../../skeleton/index';
import { HANDSHAPE_TOLERANCE, HAND_LANDMARKS, HAND_TIPS } from './constants';

type Side = 'left' | 'right';

/** What each of the six numbers of the descriptor describes: the five fingertips (thumb to little finger), then the gap between the thumb tip and the index tip. */
export const COMPONENTS: readonly string[] = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger', 'thumb and index finger'];
export const DESCRIPTOR_LENGTH = COMPONENTS.length;

/** Six numbers: for each fingertip, its distance from the wrist over the wrist-to-middle-knuckle length; then the thumb-to-index tip distance over the same length. */
export type Descriptor = readonly number[];

/** How the take differs from the attempt, in words the hint can use. `apart` and `together` are for the thumb-index gap. */
export type Direction = 'open' | 'curled' | 'apart' | 'together';

const dist = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The descriptor of one hand in one frame, or null when the hand is missing landmarks or has no size (the wrist and the middle knuckle coincide). */
export function descriptorOf(hand: readonly Point3[] | undefined): Descriptor | null {
  if (!hand || hand.length < HAND_LANDMARKS) return null;
  const wrist = hand[HAND_WRIST] as Point3;
  const scale = dist(wrist, hand[HAND_MIDDLE_MCP] as Point3);
  if (!(scale > 0) || !Number.isFinite(scale)) return null;
  const tips = HAND_TIPS.map((i) => hand[i] as Point3);
  const out = [...tips.map((t) => dist(t, wrist) / scale), dist(tips[0] as Point3, tips[1] as Point3) / scale];
  return out.every(Number.isFinite) ? out : null;
}

/** The component-wise mean of descriptors, or null for none. */
export function meanDescriptor(list: readonly Descriptor[]): Descriptor | null {
  if (list.length === 0) return null;
  return Array.from({ length: DESCRIPTOR_LENGTH }, (_v, k) => list.reduce((sum, d) => sum + (d[k] as number), 0) / list.length);
}

/** The feature spec for one hand, used to find the frames in which that hand was clearly visible. */
const spec = (side: Side): FeatureSpec => ({ name: 'handshape', bodyPart: `${side} hand`, parts: [{ name: `${side} hand`, source: side === 'left' ? 'leftHand' : 'rightHand', indices: Array.from({ length: HAND_LANDMARKS }, (_v, i) => i) }] });

/**
 * The descriptors of the first and the second half of the frames in which the hand was clearly visible (the first half takes the extra frame when the count
 * is odd), or null when fewer than two such frames have a usable hand. Two halves let a sign that changes shape be compared at its start and at its end.
 */
export function halvesOf(frames: readonly NormalisedFrame[], side: Side): { readonly first: Descriptor; readonly second: Descriptor } | null {
  const ds: Descriptor[] = [];
  for (const f of visibleFrames(frames, spec(side))) {
    const d = descriptorOf(f.hands?.[side]);
    if (d) ds.push(d);
  }
  if (ds.length < 2) return null;
  const cut = Math.ceil(ds.length / 2);
  const first = meanDescriptor(ds.slice(0, cut));
  const second = meanDescriptor(ds.slice(cut));
  return first && second ? { first, second } : null;
}

export type HandshapeJudgement =
  | { readonly status: 'match' }
  | { readonly status: 'uncertain' }
  /** The component with the largest difference, as a body part ("index finger"), and which way the take differs; `half` is where it was largest (1 start, 2 end). */
  | { readonly status: 'mismatch'; readonly component: number; readonly finger: string; readonly direction: Direction; readonly half: 1 | 2; readonly difference: number };

/**
 * Compares the attempt's handshape with the closest take (Req 4.7). Only frames in which the hand was clearly visible are used, in the attempt and in the take.
 * Every component within HANDSHAPE_TOLERANCE in both halves is a match; any component beyond HANDSHAPE_TOLERANCE + UNCERTAIN_MARGIN is a mismatch; otherwise uncertain.
 * With no usable frames in the attempt or in the take it is uncertain (the take cannot be compared with, or the hand was not seen).
 */
export function handshapeVerdict(attempt: readonly NormalisedFrame[], take: readonly NormalisedFrame[], side: Side = 'right'): HandshapeJudgement {
  const a = halvesOf(attempt, side);
  const t = halvesOf(take, side);
  if (!a || !t) return { status: 'uncertain' };
  let worst = { diff: -1, component: 0, half: 1 as 1 | 2, signed: 0 };
  for (const half of [1, 2] as const) {
    const mine = half === 1 ? a.first : a.second;
    const theirs = half === 1 ? t.first : t.second;
    for (let k = 0; k < DESCRIPTOR_LENGTH; k++) {
      const signed = (theirs[k] as number) - (mine[k] as number);
      if (Math.abs(signed) > worst.diff) worst = { diff: Math.abs(signed), component: k, half, signed };
    }
  }
  if (worst.diff <= HANDSHAPE_TOLERANCE) return { status: 'match' };
  if (worst.diff <= HANDSHAPE_TOLERANCE + UNCERTAIN_MARGIN) return { status: 'uncertain' };
  const pinch = worst.component === DESCRIPTOR_LENGTH - 1;
  const direction: Direction = worst.signed > 0 ? (pinch ? 'apart' : 'open') : pinch ? 'together' : 'curled';
  return { status: 'mismatch', component: worst.component, finger: COMPONENTS[worst.component] as string, direction, half: worst.half, difference: worst.diff };
}

/** True when the hand was clearly visible in this frame (exported for the checker and the tests). */
export const handSeen = (frame: NormalisedFrame, side: Side): boolean => isFeatureVisible(frame, spec(side));

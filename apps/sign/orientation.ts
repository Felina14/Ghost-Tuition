// Which hands the learner used, from the pose wrists only (design.md "Orientation and mirroring", Req 4.4, 6.7, 8.1 to 8.3).
// Everything here reads pose landmarks, which stay visible when the hands overlap, so a hand flag never changes the result.
import { MIN_FEATURE_VISIBLE_FRAMES, POSE_LEFT_WRIST, POSE_RIGHT_WRIST, isFeatureVisible } from '../../skeleton/index';
import type { FeatureSpec, NormalisedFrame, PartSpec, Side, UnseenFeature } from '../../skeleton/index';
import { HAND_PLAY_ABOVE_HIPS, HAND_PLAY_MIN_FRACTION, POSE_LEFT_HIP, POSE_RIGHT_HIP } from './constants';
import type { HandUse, Orientation } from './types';

/** The name the "could not see" notice uses for this check (the feature is called `hand`, as in the feature table of the design). */
export const HAND_FEATURE = 'hand';

const pose = (name: string, index: number): PartSpec => ({ name, source: 'pose', indices: [index] });
const WRIST: Readonly<Record<Side, PartSpec>> = { left: pose('left wrist', POSE_LEFT_WRIST), right: pose('right wrist', POSE_RIGHT_WRIST) };
const HIPS: readonly PartSpec[] = [pose('left hip', POSE_LEFT_HIP), pose('right hip', POSE_RIGHT_HIP)];

/** A hand can be measured in a frame when its wrist and both hips were seen at or above CONFIDENCE_THRESHOLD: the hips give the line the wrist is compared with. */
const measurable = (side: Side): FeatureSpec => ({ name: HAND_FEATURE, bodyPart: `${side} hand`, parts: [WRIST[side], ...HIPS] });

export interface HandCounts {
  /** Frames in which the wrist and both hips were seen. */
  readonly measured: number;
  /** Of those, frames in which the wrist was raised above the hips by more than HAND_PLAY_ABOVE_HIPS. */
  readonly raised: number;
}

/** True when the hand was measured in at least MIN_FEATURE_VISIBLE_FRAMES frames: otherwise it is "not seen", which is not the same as "not used". */
export const isSeen = (c: HandCounts): boolean => c.measured >= MIN_FEATURE_VISIBLE_FRAMES;
/** True when the hand was seen and raised in at least HAND_PLAY_MIN_FRACTION of the frames it was measured in. */
export const isUsed = (c: HandCounts): boolean => isSeen(c) && c.raised / c.measured >= HAND_PLAY_MIN_FRACTION;

function y(frame: NormalisedFrame, index: number): number {
  return frame.mode === 'body' ? (frame.pose[index]?.y ?? Number.NaN) : Number.NaN;
}

/** Counts, for one hand, the frames in which it was measured and the frames in which it was raised. Image y grows downward, so "above" is a smaller y. */
export function countHand(frames: readonly NormalisedFrame[], side: Side): HandCounts {
  const spec = measurable(side);
  const wrist = side === 'left' ? POSE_LEFT_WRIST : POSE_RIGHT_WRIST;
  let measured = 0;
  let raised = 0;
  for (const f of frames) {
    if (!isFeatureVisible(f, spec)) continue;
    measured += 1;
    const hipLine = (y(f, POSE_LEFT_HIP) + y(f, POSE_RIGHT_HIP)) / 2;
    if (y(f, wrist) < hipLine - HAND_PLAY_ABOVE_HIPS) raised += 1;
  }
  return { measured, raised };
}

/** The mistake `sign.hand` before its text is written (hints.ts writes the Mistake_Event): how many hands the sign needs and how many were used. */
export interface HandCountMistake {
  readonly kind: 'hand-count';
  readonly expected: HandUse;
  readonly actual: HandUse;
}

/** What the caller does with the window. */
export type HandDecision =
  /** Judge the frames, mirrored first when `mirrored` is true (a sign made with the left hand). */
  | { readonly kind: 'judge'; readonly mirrored: boolean }
  | HandCountMistake
  /** Nothing to judge: no hand was raised, or a needed hand was not seen. `unseen` names the hands that were not seen (never a mistake). */
  | { readonly kind: 'uncertain'; readonly unseen?: readonly UnseenFeature[] };

export interface OrientationResult {
  readonly orientation: Orientation;
  readonly decision: HandDecision;
  readonly left: HandCounts;
  readonly right: HandCounts;
}

const unseenOf = (side: Side): UnseenFeature => ({ feature: HAND_FEATURE, bodyPart: `${side} hand` });

/**
 * Which hands were used, and what that means for a sign that needs `hands` hands.
 *
 * - `orientation`: `right` or `left` when only that hand was used, `both`, or `none`. A hand that was not seen counts as not used.
 * - `one`: right is judged as it is, left is judged mirrored (Req 8.1), both is the mistake `hand-count` ("one hand" expected), none is `uncertain`,
 *   naming the hands that were not seen.
 * - `two`: both is judged as it is (the right hand is the recorded side, so a tie goes to the right: no mirroring). Otherwise a hand that was not seen
 *   is `uncertain` naming it, never a mistake; if both were seen and exactly one was raised it is the mistake `hand-count` ("both hands" expected); if neither was raised, `uncertain`.
 *
 * Reads pose landmarks only, so hand flags and hand landmarks never change the result (Req 6.2).
 */
export function orientationOf(frames: readonly NormalisedFrame[], hands: HandUse): OrientationResult {
  const left = countHand(frames, 'left');
  const right = countHand(frames, 'right');
  const usedLeft = isUsed(left);
  const usedRight = isUsed(right);
  const orientation: Orientation = usedLeft && usedRight ? 'both' : usedRight ? 'right' : usedLeft ? 'left' : 'none';
  const notSeen: UnseenFeature[] = [...(isSeen(right) ? [] : [unseenOf('right')]), ...(isSeen(left) ? [] : [unseenOf('left')])];
  const withUnseen = (): HandDecision => ({ kind: 'uncertain', ...(notSeen.length > 0 ? { unseen: notSeen } : {}) });
  const base = { orientation, left, right };

  if (hands === 'one') {
    switch (orientation) {
      case 'right':
        return { ...base, decision: { kind: 'judge', mirrored: false } };
      case 'left':
        return { ...base, decision: { kind: 'judge', mirrored: true } };
      case 'both':
        return { ...base, decision: { kind: 'hand-count', expected: 'one', actual: 'two' } };
      case 'none':
        return { ...base, decision: withUnseen() };
    }
  }
  if (orientation === 'both') return { ...base, decision: { kind: 'judge', mirrored: false } };
  if (notSeen.length > 0) return { ...base, decision: withUnseen() };
  if (orientation === 'none') return { ...base, decision: { kind: 'uncertain' } };
  return { ...base, decision: { kind: 'hand-count', expected: 'two', actual: 'one' } };
}

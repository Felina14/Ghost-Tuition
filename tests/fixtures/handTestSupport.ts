// Test-only fixtures for the hand-overlap-tracking spec. They know nothing about any App.
import {
  HAND_HOLD_MS,
  MIN_FEATURE_VISIBLE_FRAMES,
  POSE_CONTACT_DISTANCE,
  POSE_LEFT_WRIST,
  POSE_RIGHT_WRIST,
} from '../../skeleton/constants';
import type { HandsOf, NormalisedFrame, Point3 } from '../../skeleton/types/frame';

// The constants of the hand-overlap-tracking spec live in `skeleton/constants.ts` (task 3.1). They are re-exported here so the tests of this
// spec share one import.
export { HAND_HOLD_MS, MIN_FEATURE_VISIBLE_FRAMES, POSE_CONTACT_DISTANCE };

export const POSE_LEFT_WRIST_INDEX = POSE_LEFT_WRIST;
export const POSE_RIGHT_WRIST_INDEX = POSE_RIGHT_WRIST;

export type TestHandFlag = 'held' | 'overlap' | 'duplicate-label';
export type TestHandFlags = { readonly left?: TestHandFlag; readonly right?: TestHandFlag };

/** Adds `handFlags` to a frame. The cast keeps the union spread simple. */
export function withHandFlags(frame: NormalisedFrame, flags: TestHandFlags | undefined): NormalisedFrame {
  if (!flags || (!flags.left && !flags.right)) return frame;
  return { ...frame, handFlags: flags } as unknown as NormalisedFrame;
}

/** Adds `poseVisibility` to a body frame. */
export function withPoseVisibility(frame: NormalisedFrame, visibility: readonly number[]): NormalisedFrame {
  return { ...frame, poseVisibility: visibility } as unknown as NormalisedFrame;
}

export function flagsOf(frame: NormalisedFrame): TestHandFlags | undefined {
  return (frame as unknown as { handFlags?: TestHandFlags }).handFlags;
}

export function poseVisibilityOf(frame: NormalisedFrame): readonly number[] | undefined {
  return (frame as unknown as { poseVisibility?: readonly number[] }).poseVisibility;
}

/** A hand-mode Normalised_Frame with 21 points per given side. */
export function handFrame(t: number, hands: HandsOf<Point3>, confidence = 0.9): NormalisedFrame {
  return { mode: 'hand', t, confidence, hands };
}

/** A body-mode Normalised_Frame with 33 pose points. */
export function bodyFrame(t: number, pose: readonly Point3[], hands?: HandsOf<Point3>, confidence = 0.9): NormalisedFrame {
  return { mode: 'body', t, confidence, pose, ...(hands ? { hands } : {}) };
}

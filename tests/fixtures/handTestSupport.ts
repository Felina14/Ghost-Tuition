// Test-only fixtures for the hand-overlap-tracking spec. They know nothing about any App.
import {
  HAND_ASSIGN_MARGIN,
  HAND_HOLD_MS,
  HAND_OVERLAP_IOU,
  HAND_OVERLAP_SETTLE_MS,
  HAND_POSE_WRIST_MAX_DIST,
  MIN_FEATURE_VISIBLE_FRAMES,
  POSE_CONTACT_DISTANCE,
  POSE_LEFT_WRIST,
  POSE_RIGHT_WRIST,
} from '../../skeleton/constants';
import type { HandsOf, NormalisedFrame, Point3 } from '../../skeleton/types/frame';
import type { HandResultLike, NormalizedLandmarkLike, PoseResultLike } from '../../skeleton/tracker/landmarkers';

// The constants of the hand-overlap-tracking spec live in `skeleton/constants.ts` (task 3.1). They are re-exported here so the tests of this
// spec share one import.
export { HAND_ASSIGN_MARGIN, HAND_HOLD_MS, HAND_OVERLAP_IOU, HAND_OVERLAP_SETTLE_MS, HAND_POSE_WRIST_MAX_DIST, MIN_FEATURE_VISIBLE_FRAMES, POSE_CONTACT_DISTANCE };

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

const lm = (x: number, y: number, z = 0, visibility?: number): NormalizedLandmarkLike => (visibility === undefined ? { x, y, z } : { x, y, z, visibility });

/** 21 MediaPipe-shaped hand landmarks. The wrist (index 0) is at (x, y); the others fan out so the box is about 0.2 wide and 0.04 tall. */
export function handPoints(x: number, y = 0.5): NormalizedLandmarkLike[] {
  return Array.from({ length: 21 }, (_, i) => lm(x + i * 0.01, y + (i % 5) * 0.01));
}

export interface HandSpec {
  readonly label: string;
  readonly score: number;
  readonly x: number;
  readonly y?: number;
}

export function handResultOf(...hands: HandSpec[]): HandResultLike {
  return {
    landmarks: hands.map((h) => handPoints(h.x, h.y ?? 0.5)),
    handedness: hands.map((h) => [{ categoryName: h.label, score: h.score }]),
  };
}

export const NO_HANDS: HandResultLike = { landmarks: [], handedness: [] };

/** A pose result with both shoulders (11, 12) placed for a normal upright learner, plus the given wrists (anatomical left = 15, right = 16). */
export function poseWithWrists(wrists: { readonly left?: { x: number; y: number }; readonly right?: { x: number; y: number } }, visibility = 0.9): PoseResultLike {
  const pts = Array.from({ length: 33 }, (_, i) => lm(0.5, 0.5 + (i % 7) * 0.01, 0, visibility));
  pts[11] = lm(0.6, 0.4, 0, visibility);
  pts[12] = lm(0.4, 0.4, 0, visibility);
  if (wrists.left) pts[POSE_LEFT_WRIST_INDEX] = lm(wrists.left.x, wrists.left.y, 0, visibility);
  if (wrists.right) pts[POSE_RIGHT_WRIST_INDEX] = lm(wrists.right.x, wrists.right.y, 0, visibility);
  return { landmarks: [pts] };
}

/** A hand-mode Normalised_Frame with 21 points per given side. */
export function handFrame(t: number, hands: HandsOf<Point3>, confidence = 0.9): NormalisedFrame {
  return { mode: 'hand', t, confidence, hands };
}

/** A body-mode Normalised_Frame with 33 pose points. */
export function bodyFrame(t: number, pose: readonly Point3[], hands?: HandsOf<Point3>, confidence = 0.9): NormalisedFrame {
  return { mode: 'body', t, confidence, pose, ...(hands ? { hands } : {}) };
}

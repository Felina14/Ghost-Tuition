// Test-only fixtures for the hand-overlap-tracking spec. They know nothing about any App.
import * as constants from '../../skeleton/constants';
import type { HandsOf, NormalisedFrame, Point3 } from '../../skeleton/types/frame';
import type { HandResultLike, NormalizedLandmarkLike, PoseResultLike } from '../../skeleton/tracker/landmarkers';

/**
 * The constants of this spec are added to `skeleton/constants.ts` by task 3.1. Until then the tests read them
 * through the module namespace and fall back to the design's start values, so the tests compile and run before the
 * fix and pick up the real values (and any tuned ones) afterwards. Task 3.1 may replace this with direct imports.
 */
const c = constants as unknown as Readonly<Record<string, number | undefined>>;
export const HAND_HOLD_MS: number = c['HAND_HOLD_MS'] ?? 250;
export const HAND_OVERLAP_IOU: number = c['HAND_OVERLAP_IOU'] ?? 0.15;
export const HAND_OVERLAP_SETTLE_MS: number = c['HAND_OVERLAP_SETTLE_MS'] ?? 100;
export const HAND_POSE_WRIST_MAX_DIST: number = c['HAND_POSE_WRIST_MAX_DIST'] ?? 0.15;
export const HAND_ASSIGN_MARGIN: number = c['HAND_ASSIGN_MARGIN'] ?? 0.02;
export const MIN_FEATURE_VISIBLE_FRAMES: number = c['MIN_FEATURE_VISIBLE_FRAMES'] ?? 3;
export const POSE_CONTACT_DISTANCE: number = c['POSE_CONTACT_DISTANCE'] ?? 0.3;

export const POSE_LEFT_WRIST_INDEX = 15;
export const POSE_RIGHT_WRIST_INDEX = 16;

export type TestHandFlag = 'held' | 'overlap' | 'duplicate-label';
export type TestHandFlags = { readonly left?: TestHandFlag; readonly right?: TestHandFlag };

/** Adds `handFlags` (a field that exists after the fix) to a frame without depending on the new type. */
export function withHandFlags(frame: NormalisedFrame, flags: TestHandFlags | undefined): NormalisedFrame {
  if (!flags || (!flags.left && !flags.right)) return frame;
  return { ...frame, handFlags: flags } as unknown as NormalisedFrame;
}

/** Adds `poseVisibility` (a field that exists after the fix) to a body frame. */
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

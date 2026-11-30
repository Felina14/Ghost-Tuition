import { toDisplayX } from './convention';
import type { HandsOf, Landmark, LandmarkFrame, Side } from '../types/frame';

/** A copy of a frame prepared for drawing only. Same shape as the Raw_Frame. */
export type PreviewFrame = LandmarkFrame;

function flip(points: readonly Landmark[]): Landmark[] {
  return points.map((p) => ({ x: toDisplayX(p.x, true), y: p.y, z: p.z, visibility: p.visibility }));
}

/**
 * Flips only x (x -> 1 - x) on a copy used for drawing. The side keys `hands.left` and
 * `hands.right` are never swapped, and the input is not modified (Req 6.1, 6.2).
 */
export function mirrorForPreview(frame: LandmarkFrame): PreviewFrame {
  const hands = frame.hands
    ? {
        ...(frame.hands.left ? { left: flip(frame.hands.left) } : {}),
        ...(frame.hands.right ? { right: flip(frame.hands.right) } : {}),
      }
    : undefined;
  return {
    ...frame,
    ...(frame.pose ? { pose: flip(frame.pose) } : {}),
    ...(hands ? { hands } : {}),
    ...(frame.face ? { face: flip(frame.face) } : {}),
  };
}

/** Which anatomical sides have a landmark set. Sides are read from the data, never from screen position. */
export function readSides(frame: { readonly hands?: HandsOf<unknown> }): Readonly<Record<Side, boolean>> {
  return { left: frame.hands?.left !== undefined, right: frame.hands?.right !== undefined };
}

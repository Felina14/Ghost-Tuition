import { HAND_LABEL_MIN_SCORE } from '../constants';
import type { HandsOf, Landmark, Point3, Side } from '../types/frame';

/** MediaPipe's handedness label, which assumes a mirrored (selfie) image. */
export type HandednessLabel = 'Left' | 'Right';

/**
 * The tracker feeds the un-mirrored video, so MediaPipe's label is the opposite of the learner's
 * anatomical side ("Left" -> right). This is the only place the swap happens; the preview mirror
 * never touches it (design.md, "Landmark labelling").
 */
export function toAnatomicalSide(label: HandednessLabel): Side {
  return label === 'Left' ? 'right' : 'left';
}

export interface DetectedHand {
  readonly label: HandednessLabel;
  /** Handedness score, 0..1. */
  readonly score: number;
  readonly landmarks: readonly Point3[];
}

function clamp01(x: number): number {
  if (!(x > 0)) return 0;
  return x > 1 ? 1 : x;
}

/**
 * Assigns anatomical sides and drops ambiguous hands (Req 1.4, 1.8). A hand is omitted when its
 * score is below HAND_LABEL_MIN_SCORE, or when two detected hands get the same label (both omitted).
 * Each landmark's visibility is the hand's score, clamped to 0..1.
 */
export function labelHands(detected: readonly DetectedHand[]): HandsOf<Landmark> {
  const counts: Record<HandednessLabel, number> = { Left: 0, Right: 0 };
  for (const h of detected) counts[h.label]++;
  const out: { left?: readonly Landmark[]; right?: readonly Landmark[] } = {};
  for (const h of detected) {
    if (counts[h.label] !== 1 || !(h.score >= HAND_LABEL_MIN_SCORE)) continue;
    const visibility = clamp01(h.score);
    out[toAnatomicalSide(h.label)] = h.landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility }));
  }
  return out;
}

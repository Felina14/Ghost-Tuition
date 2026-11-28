import { CONFIDENCE_THRESHOLD } from '../constants';
import type { LandmarkerName, NormalisationMode, PartStatus, RequiredPartName, Side } from '../types/frame';

/**
 * The Required_Parts for an App: both shoulders when `pose` is declared, the head when `face` is
 * declared, and each hand in `requiredHands` (default left and right) when `hands` is declared.
 * In `hand` mode the shoulders are not required, so a frame is never lost for missing shoulders (Req 5.12).
 * Parts of undeclared landmarkers are never required (Req 3.6 to 3.8, 7.2).
 * For an App with the `air` input, `penHand` is also required when `hands` is declared, so a pen hand that
 * leaves the view pauses the lesson through the normal loss path and never counts as a mistake (Req 3.8, 3.9).
 */
export function requiredParts(
  declaredLandmarkers: readonly LandmarkerName[],
  requiredHands: readonly Side[] | undefined,
  mode: NormalisationMode,
  penHand?: Side,
): readonly RequiredPartName[] {
  const parts: RequiredPartName[] = [];
  if (declaredLandmarkers.includes('pose') && mode === 'body') parts.push('leftShoulder', 'rightShoulder');
  if (declaredLandmarkers.includes('face')) parts.push('head');
  if (declaredLandmarkers.includes('hands')) {
    const hands = requiredHands ?? (['left', 'right'] as const);
    if (hands.includes('left') || penHand === 'left') parts.push('leftHand');
    if (hands.includes('right') || penHand === 'right') parts.push('rightHand');
  }
  return parts;
}

function clamp01(x: number): number {
  if (!(x > 0)) return 0; // also maps NaN to 0
  return x > 1 ? 1 : x;
}

/**
 * Minimum confidence over the Required_Parts, clamped to 0..1. An undetected part counts as 0.
 * With no Required_Parts the confidence is 0 (design.md, "Per-frame confidence").
 */
export function frameConfidence(
  parts: Readonly<Record<RequiredPartName, PartStatus>>,
  required: readonly RequiredPartName[],
): number {
  if (required.length === 0) return 0;
  let min = 1;
  for (const name of required) {
    const p = parts[name];
    const c = p.detected ? clamp01(p.confidence) : 0;
    if (c < min) min = c;
  }
  return min;
}

/** A frame is low-confidence only when strictly below the threshold; equal is not low (Req 4.4, 4.5). */
export function isLowConfidence(confidence: number): boolean {
  return confidence < CONFIDENCE_THRESHOLD;
}

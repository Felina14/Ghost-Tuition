import { MIN_STROKE_EXTENT } from '../constants';
import type { NormalisedStrokes, Stroke } from '../types/stroke';

/**
 * Stroke_Normalisation (Req 4.7 to 4.9, design.md "Stroke_Normalisation"). Pure and deterministic.
 *
 * The bounding box covers the points of the whole attempt, so the relative position of strokes survives.
 * The box's minimum corner becomes (0, 0) and one factor, the longer box side, scales x and y, so the
 * shape keeps its aspect ratio and every coordinate lies in 0..1. Stroke count and order, point counts
 * and timestamps are kept. `source` is dropped, so a Checker cannot depend on where a stroke came from.
 *
 * Returns `null` ("not normalisable") when the attempt has no points, when the longer side is below
 * MIN_STROKE_EXTENT, or when a coordinate is not a finite number (a corrupt sample must not reach a Checker).
 */
export function normaliseStrokes(strokes: readonly Stroke[]): NormalisedStrokes | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const stroke of strokes) {
    for (const p of stroke.points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      count += 1;
    }
  }
  if (count === 0) return null;
  const scale = Math.max(maxX - minX, maxY - minY);
  if (!(scale >= MIN_STROKE_EXTENT)) return null;
  return {
    strokes: strokes.map((stroke) => ({
      points: stroke.points.map((p) => ({ x: (p.x - minX) / scale, y: (p.y - minY) / scale, t: p.t })),
    })),
  };
}

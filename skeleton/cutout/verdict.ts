import { MASK_MAX_BBOX_COVERAGE, MASK_MAX_COVERAGE, MASK_MAX_RAGGED_RATIO, MASK_MIN_COVERAGE } from '../constants';
import type { MaskShape, MaskStats, MaskVerdict } from './types';

/** Share of the photo the mask covers, 0..1. 0 when there are no pixels. */
export function maskCoverage(stats: MaskStats): number {
  if (!(stats.total > 0)) return 0;
  return Math.min(1, Math.max(0, stats.foreground / stats.total));
}

/**
 * Pure. `shape` is the shape of the cleaned mask, or null when the segmenter threw, failed to load, returned no mask, or the mask cleaned
 * to nothing (photo-run Req 1.4, photo-run-polish 9.7). The checks run in a fixed order, so a mask that crosses several limits always
 * gets the same reason: `failure`, then `tiny` (below MASK_MIN_COVERAGE), `whole_photo` (above MASK_MAX_COVERAGE), `too_big` (bounding box
 * above MASK_MAX_BBOX_COVERAGE) and `ragged` (perimeter squared over area above MASK_MAX_RAGGED_RATIO). Otherwise the mask is used.
 * Each limit is inclusive on the keep side.
 */
export function maskVerdict(shape: MaskShape | null): MaskVerdict {
  if (shape === null) return { kind: 'rounded_crop', reason: 'failure' };
  if (!(shape.coverage >= MASK_MIN_COVERAGE)) return { kind: 'rounded_crop', reason: 'tiny' };
  if (shape.coverage > MASK_MAX_COVERAGE) return { kind: 'rounded_crop', reason: 'whole_photo' };
  if (shape.bboxCoverage > MASK_MAX_BBOX_COVERAGE) return { kind: 'rounded_crop', reason: 'too_big' };
  if (!(shape.raggedRatio <= MASK_MAX_RAGGED_RATIO)) return { kind: 'rounded_crop', reason: 'ragged' };
  return { kind: 'use_mask' };
}

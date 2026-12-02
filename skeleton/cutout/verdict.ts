import { MASK_MAX_COVERAGE, MASK_MIN_COVERAGE } from '../constants';
import type { MaskStats, MaskVerdict } from './types';

/** Share of the photo the mask covers, 0..1. 0 when there are no pixels. */
export function maskCoverage(stats: MaskStats): number {
  if (!(stats.total > 0)) return 0;
  return Math.min(1, Math.max(0, stats.foreground / stats.total));
}

/**
 * Pure. `stats` is null when the segmenter threw, failed to load or returned no mask (Req 1.4). A mask below
 * MASK_MIN_COVERAGE is `tiny` (1.5), above MASK_MAX_COVERAGE is `whole_photo` (1.6), otherwise it is used (1.7).
 * The thresholds are inclusive on the keep side.
 */
export function maskVerdict(stats: MaskStats | null): MaskVerdict {
  if (stats === null) return { kind: 'rounded_crop', reason: 'failure' };
  const c = maskCoverage(stats);
  if (c < MASK_MIN_COVERAGE) return { kind: 'rounded_crop', reason: 'tiny' };
  if (c > MASK_MAX_COVERAGE) return { kind: 'rounded_crop', reason: 'whole_photo' };
  return { kind: 'use_mask' };
}

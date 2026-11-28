import {
  DTW_BAND_FRACTION,
  DTW_MATCH_THRESHOLD,
  DTW_MAX_TIME_SCALE,
  DTW_MIN_TIME_SCALE,
  MIN_FEATURE_VISIBLE_FRAMES,
  MIN_SEQUENCE_FRAMES,
  UNCERTAIN_MARGIN,
} from '../constants';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { UnseenFeature } from '../types/judging';
import { dist, isPartVisible, partPoints, type PartSpec } from './landmarks';

export interface SequenceConfig {
  /** The landmark subset to compare. Parts also name the contributions on a mismatch. */
  readonly parts: readonly PartSpec[];
  /** Default DTW_MATCH_THRESHOLD. */
  readonly matchThreshold?: number;
  /** Default DTW_BAND_FRACTION. A value of 1 or more disables the band. */
  readonly bandFraction?: number;
}

export interface PartContribution {
  readonly part: string;
  /** Share of the DTW distance caused by this part. The contributions sum to the distance. */
  readonly contribution: number;
}

export type SequenceStatus = 'match' | 'uncertain' | 'mismatch';

export interface SequenceComparison {
  readonly status: SequenceStatus;
  /** DTW distance, or null when no distance was computed. */
  readonly distance: number | null;
  /** Why the result is not a plain distance verdict. */
  readonly reason?: 'too-short' | 'missing-landmarks' | 'empty-target' | 'no-parts' | 'timing' | 'unseen';
  /** Set with reason `unseen`: the parts that were visible in fewer than MIN_FEATURE_VISIBLE_FRAMES learner frames. */
  readonly unseen?: readonly UnseenFeature[];
  /** Set on a mismatch that came from the distance. */
  readonly contributions: readonly PartContribution[];
}

export interface DtwResult {
  readonly distance: number;
  /** Cells (i, j), 0-based, from start to end. Empty when the end cell is unreachable. */
  readonly path: readonly (readonly [number, number])[];
}

/**
 * Banded symmetric DTW. Steps (1,0), (0,1), (1,1); the diagonal step costs twice the cell cost;
 * the total is divided by n + m. Cell (i, j) is inside the band when |i*m - j*n| <= w * min(n, m)
 * with w = ceil(bandFraction * max(n, m)), which is the band in normalised time and so does not
 * change when the arguments are swapped.
 */
export function dtw(n: number, m: number, cost: (i: number, j: number) => number, bandFraction: number): DtwResult {
  const w = Math.ceil(bandFraction * Math.max(n, m));
  const lim = w * Math.min(n, m);
  const inBand = (i: number, j: number): boolean => Math.abs((i + 1) * m - (j + 1) * n) <= lim;
  const D: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  (D[0] as number[])[0] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (!inBand(i - 1, j - 1)) continue;
      const c = cost(i - 1, j - 1);
      const diag = (D[i - 1] as number[])[j - 1] as number;
      const up = (D[i - 1] as number[])[j] as number;
      const left = (D[i] as number[])[j - 1] as number;
      (D[i] as number[])[j] = Math.min(diag + 2 * c, up + c, left + c);
    }
  }
  const total = (D[n] as number[])[m] as number;
  if (!Number.isFinite(total)) return { distance: Infinity, path: [] };
  const path: [number, number][] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const c = cost(i - 1, j - 1);
    const here = (D[i] as number[])[j] as number;
    const diag = ((D[i - 1] as number[])[j - 1] as number) + 2 * c;
    if (here === diag) {
      i--;
      j--;
    } else if (here === ((D[i - 1] as number[])[j] as number) + c) i--;
    else j--;
  }
  path.reverse();
  return { distance: total / (n + m), path };
}

function hasAll(frames: readonly NormalisedFrame[], parts: readonly PartSpec[]): boolean {
  return frames.every((f) => parts.every((p) => partPoints(f, p) !== undefined));
}

/**
 * Sequence_Helper. Frame distance is the mean Euclidean distance over the configured landmarks that were visible in the learner's
 * frame (`isPartVisible`: a hand part needs an unflagged hand, a pose part visible pose landmarks). A learner frame in which no part
 * was visible is left out. With every part visible in every frame this is the plain mean over all landmarks.
 * Rules, in order: no configured parts, empty target, learner shorter than MIN_SEQUENCE_FRAMES, or
 * target frames missing landmarks give `uncertain`; a part visible in fewer than MIN_FEATURE_VISIBLE_FRAMES learner frames gives
 * `uncertain` with reason `unseen` and the parts named; a frame-count ratio outside [DTW_MIN_TIME_SCALE,
 * DTW_MAX_TIME_SCALE] is a `mismatch` with reason `timing`; otherwise the DTW distance decides:
 * <= threshold match, <= threshold + UNCERTAIN_MARGIN uncertain, else mismatch with contributions.
 */
export function compareSequence(
  learner: readonly NormalisedFrame[],
  target: readonly NormalisedFrame[],
  config: SequenceConfig,
): SequenceComparison {
  const none = (status: SequenceStatus, reason: SequenceComparison['reason']): SequenceComparison => ({
    status,
    distance: null,
    ...(reason ? { reason } : {}),
    contributions: [],
  });
  const parts = config.parts;
  if (parts.length === 0) return none('uncertain', 'no-parts');
  if (target.length === 0) return none('uncertain', 'empty-target');
  if (learner.length < MIN_SEQUENCE_FRAMES) return none('uncertain', 'too-short');
  if (!hasAll(target, parts)) return none('uncertain', 'missing-landmarks');

  // Which parts were really seen in which learner frames.
  const seen = learner.map((f) => parts.map((p) => isPartVisible(f, p)));
  const unseenParts = parts.filter((_p, k) => seen.filter((row) => row[k]).length < MIN_FEATURE_VISIBLE_FRAMES);
  if (unseenParts.length > 0) {
    return { ...none('uncertain', 'unseen'), unseen: unseenParts.map((p) => ({ feature: p.name, bodyPart: p.name })) };
  }
  const ratio = learner.length / target.length;
  if (ratio < DTW_MIN_TIME_SCALE || ratio > DTW_MAX_TIME_SCALE) return none('mismatch', 'timing');

  // Learner frames in which no part was seen are left out of the alignment.
  const kept = learner.map((_f, i) => i).filter((i) => (seen[i] as boolean[]).some(Boolean));
  const lengths = parts.map((p) => p.indices.length);
  /** Landmarks of the parts visible in learner frame `i`: the divisor of that frame's cost. */
  const visibleTotal = (i: number): number => lengths.reduce((s, n, k) => ((seen[i] as boolean[])[k] ? s + n : s), 0);
  // Per-part mean distance of one cell, weighted by that part's share of the visible landmarks.
  const partCost = (i: number, j: number, k: number): number => {
    if (!(seen[i] as boolean[])[k]) return 0;
    const part = parts[k] as PartSpec;
    const a = partPoints(learner[i] as NormalisedFrame, part) as Point3[];
    const b = partPoints(target[j] as NormalisedFrame, part) as Point3[];
    let sum = 0;
    for (let x = 0; x < a.length; x++) sum += dist(a[x] as Point3, b[x] as Point3);
    return sum / visibleTotal(i); // already weighted: sum over parts of this equals the mean over all visible landmarks
  };
  const cost = (ki: number, j: number): number => {
    const i = kept[ki] as number;
    return parts.reduce((s, _p, k) => s + partCost(i, j, k), 0);
  };

  const { distance, path } = dtw(kept.length, target.length, cost, config.bandFraction ?? DTW_BAND_FRACTION);
  if (!Number.isFinite(distance)) return none('uncertain', undefined);
  const threshold = config.matchThreshold ?? DTW_MATCH_THRESHOLD;
  if (distance <= threshold) return { status: 'match', distance, contributions: [] };
  if (distance <= threshold + UNCERTAIN_MARGIN) return { status: 'uncertain', distance, contributions: [] };

  // Re-walk the path, giving each cell the weight of the step that entered it (2 for diagonal).
  const sums = parts.map(() => 0);
  path.forEach(([ki, j], idx) => {
    const i = kept[ki] as number;
    const prev = path[idx - 1];
    const diagonal = prev === undefined || (ki - prev[0] === 1 && j - prev[1] === 1);
    const weight = diagonal ? 2 : 1;
    parts.forEach((_p, k) => {
      sums[k] = (sums[k] as number) + weight * partCost(i, j, k);
    });
  });
  const denom = kept.length + target.length;
  return {
    status: 'mismatch',
    distance,
    contributions: parts.map((p, k) => ({ part: p.name, contribution: (sums[k] as number) / denom })),
  };
}

import { DEFAULT_POSE_TOLERANCE, UNCERTAIN_MARGIN } from '../constants';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { dist, isPartVisible, partPoints, type PartSpec } from './landmarks';

export type PartVerdict = 'match' | 'uncertain' | 'mismatch';

export interface PartComparison {
  readonly part: string;
  /** Mean landmark distance, or null when the part could not be measured. */
  readonly distance: number | null;
  readonly tolerance: number;
  readonly verdict: PartVerdict;
}

export interface PartMismatch {
  readonly part: string;
  readonly distance: number;
  readonly tolerance: number;
  /** Centroid of the target landmarks, as text. */
  readonly expected: string;
  /** Centroid of the learner's landmarks, as text. */
  readonly actual: string;
}

export interface PoseComparison {
  readonly status: PartVerdict;
  readonly parts: readonly PartComparison[];
  readonly mismatches: readonly PartMismatch[];
}

export interface PoseConfig {
  readonly parts: readonly PartSpec[];
  /** Used for parts without their own tolerance. Default DEFAULT_POSE_TOLERANCE. */
  readonly defaultTolerance?: number;
}

function centroid(points: readonly Point3[]): string {
  const n = points.length;
  const c = points.reduce((a, p) => ({ x: a.x + p.x / n, y: a.y + p.y / n, z: a.z + p.z / n }), { x: 0, y: 0, z: 0 });
  return `(${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)})`;
}

/**
 * Static_Pose_Helper. Per configured part, the distance is the mean Euclidean distance between
 * actual and target landmarks. d <= tol is a match; tol < d <= tol + UNCERTAIN_MARGIN is uncertain;
 * larger is a mismatch. A part that cannot be measured (missing landmarks, or a hand part whose hand is held, overlapping or has a
 * duplicate label, or pose landmarks below CONFIDENCE_THRESHOLD) is uncertain; the other parts are judged as before. Overall:
 * any mismatch wins, then any uncertain, else match. With no configured parts the result is uncertain.
 */
export function comparePose(frame: NormalisedFrame, target: NormalisedFrame, config: PoseConfig): PoseComparison {
  const parts: PartComparison[] = [];
  const mismatches: PartMismatch[] = [];
  for (const spec of config.parts) {
    const tolerance = spec.tolerance ?? config.defaultTolerance ?? DEFAULT_POSE_TOLERANCE;
    const actual = isPartVisible(frame, spec) ? partPoints(frame, spec) : undefined; // a part that was not really seen is not measured
    const expected = partPoints(target, spec);
    if (!actual || !expected) {
      parts.push({ part: spec.name, distance: null, tolerance, verdict: 'uncertain' });
      continue;
    }
    const d = actual.reduce((sum, p, i) => sum + dist(p, expected[i] as Point3), 0) / actual.length;
    if (!Number.isFinite(d)) {
      parts.push({ part: spec.name, distance: null, tolerance, verdict: 'uncertain' });
    } else if (d <= tolerance) {
      parts.push({ part: spec.name, distance: d, tolerance, verdict: 'match' });
    } else if (d <= tolerance + UNCERTAIN_MARGIN) {
      parts.push({ part: spec.name, distance: d, tolerance, verdict: 'uncertain' });
    } else {
      parts.push({ part: spec.name, distance: d, tolerance, verdict: 'mismatch' });
      mismatches.push({ part: spec.name, distance: d, tolerance, expected: centroid(expected), actual: centroid(actual) });
    }
  }
  let status: PartVerdict = 'match';
  if (parts.length === 0 || parts.some((p) => p.verdict === 'uncertain')) status = 'uncertain';
  if (parts.some((p) => p.verdict === 'mismatch')) status = 'mismatch';
  return { status, parts, mismatches };
}

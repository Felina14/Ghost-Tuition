import { MAX_STROKE_POINTS, MIN_STROKE_POINT_DISTANCE } from '../board/constants';
import type { Stroke, StrokePoint, StrokeSource } from '../../../skeleton/index';

/** What `appendPoint` reports. `full` is true once the stroke holds MAX_STROKE_POINTS points: the caller then ends and delivers it (Req 2.7). */
export interface AppendResult {
  readonly stroke: Stroke;
  /** False when the point was dropped (too close to the last kept point, or the stroke was already full). */
  readonly kept: boolean;
  readonly full: boolean;
}

/** A new stroke with no points. */
export function emptyStroke(source: StrokeSource): Stroke {
  return { source, points: [] };
}

/**
 * The pure Stroke_Builder, shared by touch and air-pen so both obey the same limits (Req 3.4).
 * The first point is always kept. Later points closer than MIN_STROKE_POINT_DISTANCE to the last
 * kept point are dropped. Nothing is added to a stroke that already holds MAX_STROKE_POINTS points.
 * A point with a non-finite coordinate is dropped.
 */
export function appendPoint(stroke: Stroke, point: StrokePoint): AppendResult {
  const n = stroke.points.length;
  if (n >= MAX_STROKE_POINTS) return { stroke, kept: false, full: true };
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return { stroke, kept: false, full: false };
  const last = stroke.points[n - 1];
  if (last !== undefined && Math.hypot(point.x - last.x, point.y - last.y) < MIN_STROKE_POINT_DISTANCE) {
    return { stroke, kept: false, full: false };
  }
  const next: Stroke = { source: stroke.source, points: [...stroke.points, point] };
  return { stroke: next, kept: true, full: next.points.length >= MAX_STROKE_POINTS };
}

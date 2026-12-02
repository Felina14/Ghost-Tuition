import { HOME_EYE_SHIFT_PX, HOME_HEAD_TURN_MAX_DEG, HOME_HEAD_TURN_REACH_PX, HOME_WAVE_RANGE_PX } from '../constants';
import type { Point } from './parallax';

function finite(p: Point, c: Point): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(c.x) && Number.isFinite(c.y);
}

/** Pure. Head turn in degrees toward the pointer: positive when the pointer is to the right of Bones, within ±`HOME_HEAD_TURN_MAX_DEG`. */
export function headAngle(pointer: Point, bonesCentre: Point): number {
  if (!finite(pointer, bonesCentre)) return 0;
  const t = Math.min(1, Math.max(-1, (pointer.x - bonesCentre.x) / HOME_HEAD_TURN_REACH_PX));
  return t * HOME_HEAD_TURN_MAX_DEG + 0;
}

/** Pure. Pupil offset in px toward the pointer, never longer than `HOME_EYE_SHIFT_PX`. */
export function eyeShift(pointer: Point, bonesCentre: Point): Point {
  if (!finite(pointer, bonesCentre)) return { x: 0, y: 0 };
  const dx = pointer.x - bonesCentre.x;
  const dy = pointer.y - bonesCentre.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x: 0, y: 0 };
  const len = HOME_EYE_SHIFT_PX * Math.min(1, dist / HOME_HEAD_TURN_REACH_PX);
  return { x: (dx / dist) * len, y: (dy / dist) * len };
}

/** Pure. True when the pointer is closer than `HOME_WAVE_RANGE_PX` to Bones. */
export function isNear(pointer: Point, bonesCentre: Point): boolean {
  if (!finite(pointer, bonesCentre)) return false;
  return Math.hypot(pointer.x - bonesCentre.x, pointer.y - bonesCentre.y) < HOME_WAVE_RANGE_PX;
}

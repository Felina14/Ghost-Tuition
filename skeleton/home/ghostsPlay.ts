import { AMBIENT_GHOST_SIZE_PX, AMBIENT_KEEP_OUT_MARGIN_PX, HOME_GHOST_FLEE_RANGE_PX, HOME_GHOST_FLEE_SPEED_PX_S, HOME_GHOST_RESPAWN_TRIES } from '../constants';
import { grow, intersects, type Rect } from '../stage/rect';
import type { Point } from './parallax';

/**
 * Pure. One step of a ghost (its top-left point) away from the pointer. It moves only when the pointer is within
 * `HOME_GHOST_FLEE_RANGE_PX`; otherwise, or with no pointer, the point is returned unchanged.
 */
export function fleeStep(ghost: Point, pointer: Point | null, dtMs: number): Point {
  if (pointer === null || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return ghost;
  if (!Number.isFinite(dtMs) || dtMs <= 0) return ghost;
  const dx = ghost.x - pointer.x;
  const dy = ghost.y - pointer.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= HOME_GHOST_FLEE_RANGE_PX) return ghost;
  // Straight on top of the pointer: any direction is away. Use right.
  const ux = dist === 0 ? 1 : dx / dist;
  const uy = dist === 0 ? 0 : dy / dist;
  const step = (HOME_GHOST_FLEE_SPEED_PX_S * dtMs) / 1000;
  return { x: ghost.x + ux * step, y: ghost.y + uy * step };
}

function free(spot: Point, size: number, keepOut: readonly Rect[]): boolean {
  const box: Rect = { x: spot.x, y: spot.y, w: size, h: size };
  return keepOut.every((k) => !intersects(box, grow(k, AMBIENT_KEEP_OUT_MARGIN_PX)));
}

/**
 * Pure given `random`. Where a new ghost (top-left, `size` px square) appears: up to `HOME_GHOST_RESPAWN_TRIES` random
 * spots inside `bounds` that are outside every keep-out rectangle (grown by the ambient margin) and not `avoid`, then
 * the first free corner, then `null` (skip this respawn).
 */
export function respawnPosition(keepOut: readonly Rect[], bounds: Rect, random: () => number, avoid: Point, size: number = AMBIENT_GHOST_SIZE_PX): Point | null {
  const spanX = Math.max(0, bounds.w - size);
  const spanY = Math.max(0, bounds.h - size);
  const ok = (p: Point): boolean => !(p.x === avoid.x && p.y === avoid.y) && free(p, size, keepOut);
  for (let i = 0; i < HOME_GHOST_RESPAWN_TRIES; i += 1) {
    const p = { x: bounds.x + random() * spanX, y: bounds.y + random() * spanY };
    if (Number.isFinite(p.x) && Number.isFinite(p.y) && ok(p)) return p;
  }
  const corners: Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + spanX, y: bounds.y },
    { x: bounds.x, y: bounds.y + spanY },
    { x: bounds.x + spanX, y: bounds.y + spanY },
  ];
  return corners.find(ok) ?? null;
}

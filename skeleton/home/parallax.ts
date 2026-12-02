import { HOME_PARALLAX_MAX_PX } from '../constants';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Viewport {
  readonly w: number;
  readonly h: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** The pointer on one axis as -1 (start edge) to 1 (end edge), clamped, so a pointer outside the window counts as the edge. A bad number gives 0. */
function unit(v: number, size: number): number {
  if (!Number.isFinite(v) || !Number.isFinite(size) || size <= 0) return 0;
  return clamp((v / size) * 2 - 1, -1, 1);
}

/**
 * Pure. The shift in px of one parallax layer for a pointer position: opposite the pointer from the centre, scaled by the
 * layer's depth (0 to 1), and clamped to `HOME_PARALLAX_MAX_PX` on each axis. A non-finite input gives 0.
 */
export function parallaxOffset(pointer: Point, viewport: Viewport, depth: number): Point {
  const d = Number.isFinite(depth) ? clamp(depth, 0, 1) : 0;
  const max = HOME_PARALLAX_MAX_PX;
  // `+ 0` turns -0 into 0.
  return {
    x: clamp(-unit(pointer.x, viewport.w) * d * max, -max, max) + 0,
    y: clamp(-unit(pointer.y, viewport.h) * d * max, -max, max) + 0,
  };
}

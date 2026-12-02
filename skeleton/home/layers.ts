import { HOME_LAYER_DEPTHS, HOME_PARALLAX_EASE_MS } from '../constants';
import { parallaxOffset, type Point, type Viewport } from './parallax';

const ZERO: Point = { x: 0, y: 0 };

/**
 * Pure. One offset per layer, far to near. Zero for every layer when motion is not allowed or there is no pointer
 * (touch, or the pointer left the window).
 */
export function layerOffsets(pointer: Point | null, viewport: Viewport, motionAllowed: boolean): readonly Point[] {
  if (!motionAllowed || pointer === null) return HOME_LAYER_DEPTHS.map(() => ZERO);
  return HOME_LAYER_DEPTHS.map((depth) => parallaxOffset(pointer, viewport, depth));
}

/** The part of an element `applyParallax` writes: only `transform`. */
export interface TransformTarget {
  readonly style: { transform: string };
}

/** Sets only `transform` on each layer (a GPU transform, no layout). Layers and offsets pair by index. */
export function applyParallax(layers: readonly TransformTarget[], offsets: readonly Point[]): void {
  layers.forEach((layer, i) => {
    const o = offsets[i] ?? ZERO;
    layer.style.transform = `translate3d(${o.x}px, ${o.y}px, 0)`;
  });
}

/**
 * Pure. Moves each current offset part of the way to its target in `dtMs`. The result lies between the current and the target value,
 * so when both are within the 24 px cap the eased offset is too. A bad `dtMs` leaves the offsets as they are.
 */
export function easeOffsets(current: readonly Point[], target: readonly Point[], dtMs: number): readonly Point[] {
  const k = Number.isFinite(dtMs) && dtMs > 0 ? 1 - Math.exp(-dtMs / HOME_PARALLAX_EASE_MS) : 0;
  return target.map((t, i) => {
    const c = current[i] ?? ZERO;
    return { x: c.x + (t.x - c.x) * k + 0, y: c.y + (t.y - c.y) * k + 0 };
  });
}

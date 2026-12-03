import type { Stroke } from '../../../skeleton/index';
import { appendPoint, emptyStroke } from './builder';

/**
 * The touch stroke model: a pure reducer over pointer events (Req 2.2, 2.4, 2.5, 2.9, 3.4).
 * The browser layer (task 10.1) turns real PointerEvents into `TouchInput`s; nothing here touches the DOM.
 */

export type PointerKind = 'down' | 'move' | 'up' | 'cancel' | 'lostcapture';

export interface PointerInput {
  readonly kind: PointerKind;
  readonly pointerId: number;
  /** True only for the primary pointer. Other pointers are ignored (Req 2.4). */
  readonly isPrimary: boolean;
  /** CSS pixels from the canvas left edge. Ignored for `lostcapture` and `cancel`. */
  readonly x: number;
  /** CSS pixels from the canvas top edge, divided by the canvas width like x (width units, y not rescaled). */
  readonly y: number;
  /** Milliseconds. */
  readonly t: number;
}

export type TouchInput =
  | PointerInput
  /** The session gate is `Active` (true) or not (false). Touch input is ignored, and an open stroke discarded, when it is not. */
  | { readonly kind: 'gate'; readonly active: boolean };

export interface TouchState {
  readonly active: boolean;
  /** The stroke being drawn and the pointer drawing it, or null. The trail is drawn from this. */
  readonly open: { readonly pointerId: number; readonly stroke: Stroke } | null;
}

export interface TouchStep {
  readonly state: TouchState;
  /** A stroke that just ended and is ready for the attempt buffer, or null. */
  readonly delivered: Stroke | null;
}

/** `active` is whether the gate is Active at start: true for Apps with no camera (the gate never leaves Active). */
export function initialTouchState(active: boolean): TouchState {
  return { active, open: null };
}

/**
 * One step. `canvasWidth` is the Touch_Canvas CSS width: points are CSS pixels divided by it, so one
 * MIN_STROKE_POINT_DISTANCE serves touch and air-pen (design.md, "Stroke_Space"). A width that is not a
 * positive finite number makes every pointer event a no-op.
 *
 * - `down` of a primary pointer starts a stroke. A primary `down` with another pointer id while a stroke is
 *   open means the old pointer is gone without an `up`, so the old stroke is discarded and a new one starts.
 * - `move` of the open pointer adds a point. When the stroke is full it is delivered and ends.
 * - `up` of the open pointer adds its last point and delivers. `lostcapture` delivers without adding a point.
 * - `cancel` of the open pointer discards the stroke and delivers nothing.
 */
export function stepTouch(state: TouchState, input: TouchInput, canvasWidth: number): TouchStep {
  if (input.kind === 'gate') {
    if (input.active === state.active) return { state, delivered: null };
    return { state: { active: input.active, open: input.active ? state.open : null }, delivered: null };
  }
  if (!state.active || !input.isPrimary || !(canvasWidth > 0) || !Number.isFinite(canvasWidth)) return { state, delivered: null };

  const point = { x: input.x / canvasWidth, y: input.y / canvasWidth, t: input.t };
  const open = state.open;

  switch (input.kind) {
    case 'down': {
      if (open !== null && open.pointerId === input.pointerId) return { state, delivered: null };
      const r = appendPoint(emptyStroke('touch'), point);
      // A first point with a non-finite coordinate is dropped, so no stroke starts.
      if (!r.kept) return { state: { active: true, open: null }, delivered: null };
      return { state: { active: true, open: { pointerId: input.pointerId, stroke: r.stroke } }, delivered: null };
    }
    case 'move': {
      if (open === null || open.pointerId !== input.pointerId) return { state, delivered: null };
      const r = appendPoint(open.stroke, point);
      if (r.full) return { state: { active: true, open: null }, delivered: r.stroke };
      if (!r.kept) return { state, delivered: null };
      return { state: { active: true, open: { pointerId: open.pointerId, stroke: r.stroke } }, delivered: null };
    }
    case 'up': {
      if (open === null || open.pointerId !== input.pointerId) return { state, delivered: null };
      const r = appendPoint(open.stroke, point);
      return { state: { active: true, open: null }, delivered: r.stroke };
    }
    case 'lostcapture': {
      if (open === null || open.pointerId !== input.pointerId) return { state, delivered: null };
      return { state: { active: true, open: null }, delivered: open.stroke };
    }
    case 'cancel': {
      if (open === null || open.pointerId !== input.pointerId) return { state, delivered: null };
      return { state: { active: true, open: null }, delivered: null };
    }
  }
}

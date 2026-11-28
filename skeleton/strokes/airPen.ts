import { HAND_INDEX_TIP } from '../constants';
import type { LandmarkFrame, Side } from '../types/frame';
import type { Stroke, StrokePoint } from '../types/stroke';
import { appendPoint, emptyStroke } from './builder';

/**
 * The air-pen core (Req 3.1 to 3.8). Pure: it turns tracked index-fingertip positions and the Pen_Control
 * state into Strokes of the same type touch produces. The controller of task 11.1 feeds it.
 */

/**
 * Index fingertip of the pen hand in Stroke_Space, or null when it cannot be read (Req 3.7).
 * x is reflected, `1 - raw.x`, so a letter written in the air reads like one written on a touch screen (Req 3.5).
 * y is divided by the aspect ratio so x and y have the same unit, the image width (Req 3.5).
 * The reflection acts on the Stroke_Space only: the hand is picked by its anatomical side as labelled by the
 * Tracker, which this function does not change (Req 3.6).
 */
export function airPenPoint(raw: LandmarkFrame, penHand: Side): StrokePoint | null {
  if (raw.lowConfidence) return null;
  const tip = raw.hands?.[penHand]?.[HAND_INDEX_TIP];
  if (tip === undefined) return null;
  if (!(raw.aspect > 0) || !Number.isFinite(raw.aspect) || !Number.isFinite(tip.x) || !Number.isFinite(tip.y)) return null;
  return { x: 1 - tip.x, y: tip.y / raw.aspect, t: raw.t };
}

export type AirPenInput =
  /** The Pen_Control changed: true is pen-down. */
  | { readonly kind: 'pen'; readonly down: boolean }
  /** A raw frame. `normalisable` is false when the Tracker marked it not normalisable (Req 3.7). */
  | { readonly kind: 'frame'; readonly raw: LandmarkFrame; readonly normalisable: boolean }
  /** The session gate is `Active` (true) or Paused, Calibrating or lost (false): Tracking_Loss ends up here (Req 3.8). */
  | { readonly kind: 'gate'; readonly active: boolean };

export interface AirPenState {
  readonly penDown: boolean;
  readonly active: boolean;
  /** The stroke being drawn, or null. The trail is drawn from this. */
  readonly open: Stroke | null;
}

export interface AirPenStep {
  readonly state: AirPenState;
  /** A stroke that just ended and is ready for the attempt buffer, or null. */
  readonly delivered: Stroke | null;
}

export const INITIAL_AIR_PEN_STATE: AirPenState = { penDown: false, active: true, open: null };

/**
 * One step.
 * - A stroke starts at the first good point after pen-down and ends, and is delivered, at pen-up (Req 3.2, 3.3).
 * - A frame adds a point only when the gate is Active, the pen is down, the frame is confident and normalisable,
 *   and the pen hand is detected. Any other frame adds nothing and leaves the open stroke as it is (Req 3.7).
 * - When the gate leaves Active the open stroke is discarded and nothing is delivered for it. Strokes that were
 *   already delivered are not touched, so completed strokes are kept (Req 3.8).
 * - If the pen is still down when the gate returns, a new stroke starts at the next good point.
 * - A stroke that reaches the point cap is delivered at once and the next good point starts a new stroke.
 */
export function stepAirPen(state: AirPenState, input: AirPenInput, penHand: Side): AirPenStep {
  switch (input.kind) {
    case 'gate':
      if (input.active === state.active) return { state, delivered: null };
      return { state: { ...state, active: input.active, open: input.active ? state.open : null }, delivered: null };
    case 'pen': {
      if (input.down === state.penDown) return { state, delivered: null };
      if (input.down) return { state: { ...state, penDown: true }, delivered: null };
      const delivered = state.open !== null && state.open.points.length > 0 ? state.open : null;
      return { state: { ...state, penDown: false, open: null }, delivered };
    }
    case 'frame': {
      if (!state.active || !state.penDown || !input.normalisable) return { state, delivered: null };
      const point = airPenPoint(input.raw, penHand);
      if (point === null) return { state, delivered: null };
      const r = appendPoint(state.open ?? emptyStroke('air'), point);
      if (r.full) return { state: { ...state, open: null }, delivered: r.stroke };
      if (!r.kept && state.open === null) return { state, delivered: null };
      return { state: { ...state, open: r.stroke }, delivered: null };
    }
  }
}

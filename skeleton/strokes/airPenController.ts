import type { LandmarkFrame, Side } from '../types/frame';
import type { Stroke } from '../types/stroke';
import type { AirTrail } from '../avatar/trail';
import { airPenPoint, INITIAL_AIR_PEN_STATE, stepAirPen, type AirPenState } from './airPen';
import type { AttemptStore } from './attemptStore';

/** What the Pen_Control shows (Req 3.9, 3.10). Changes are announced to subscribers. */
export interface AirPenView {
  readonly penDown: boolean;
  /** The session gate is Active. */
  readonly active: boolean;
  /** The pen hand was detected in the latest frame. */
  readonly handVisible: boolean;
}

export interface AirPenController {
  /** The Pen_Control changed: true is pen-down. */
  setPen(down: boolean): void;
  /** The session gate is Active (true) or Paused, Calibrating or lost (false). Discards the open stroke when it is not. */
  setActive(active: boolean): void;
  /**
   * Every raw frame the Tracker produces, with whether it could be normalised. Frames that are low-confidence, not
   * normalisable or without the pen hand add no point; they still update `handVisible`.
   */
  onFrame(raw: LandmarkFrame, normalisable: boolean): void;
  view(): AirPenView;
  /** What the Avatar draws: strokes in the attempt, the stroke in progress and the pen state. */
  trail(): AirTrail;
  /** Called when `view()` changes or a stroke is delivered. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Lesson end: discards the open stroke and empties the buffer. */
  destroy(): void;
}

export interface AirPenControllerDeps {
  /** The pen hand from the manifest (default right, applied by the caller). */
  readonly penHand: Side;
  readonly store: AttemptStore;
  /** True when the gate is Active at start. */
  readonly initialActive: boolean;
  /** Called with each completed Stroke, for an Interpreter (Req 4.6). The stroke is also added to the buffer. */
  readonly onStroke?: (stroke: Stroke) => void;
}

/**
 * Connects the gate's frames and the Pen_Control to the pure air-pen core of task 4.3. It adds the browser-facing
 * parts only: which hand is visible, the attempt buffer, and change notifications. All judging of what is a good
 * point stays in `stepAirPen` (Req 3.7).
 */
export function createAirPenController(deps: AirPenControllerDeps): AirPenController {
  let core: AirPenState = { ...INITIAL_AIR_PEN_STATE, active: deps.initialActive };
  let handVisible = false;
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());

  const deliver = (stroke: Stroke | null): void => {
    if (stroke === null) return;
    deps.store.add(stroke);
    deps.onStroke?.(stroke);
  };

  return {
    setPen(down) {
      const r = stepAirPen(core, { kind: 'pen', down }, deps.penHand);
      const changed = r.state.penDown !== core.penDown;
      core = r.state;
      deliver(r.delivered);
      if (changed || r.delivered !== null) notify();
    },
    setActive(active) {
      const r = stepAirPen(core, { kind: 'gate', active }, deps.penHand);
      const changed = r.state.active !== core.active;
      core = r.state;
      if (changed) notify();
    },
    onFrame(raw, normalisable) {
      const visible = airPenPoint(raw, deps.penHand) !== null;
      const r = stepAirPen(core, { kind: 'frame', raw, normalisable }, deps.penHand);
      core = r.state;
      deliver(r.delivered);
      if (visible !== handVisible || r.delivered !== null) {
        handVisible = visible;
        notify();
      }
    },
    view: () => ({ penDown: core.penDown, active: core.active, handVisible }),
    trail: () => ({ strokes: deps.store.state().strokes, open: core.open, penDown: core.penDown }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    destroy() {
      core = { ...INITIAL_AIR_PEN_STATE, active: core.active };
      handVisible = false;
      deps.store.clear();
      notify();
    },
  };
}

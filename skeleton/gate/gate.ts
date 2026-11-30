import { CALIBRATION_HOLD_DURATION_MS, LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import { isLowConfidence } from '../tracker/confidence';
import type { LandmarkerName, PartStatus, RequiredPartName } from '../types/frame';

/** Announced and displayed while the gate is Paused (Req 7.3). */
export const PAUSE_MESSAGE = 'Paused: come back into view';
/** Announced when the gate leaves Paused. */
export const RESUME_MESSAGE = 'Resumed';

export type GatePhase = 'Idle' | 'Explaining' | 'Calibrating' | 'Active' | 'Paused' | 'Stopped';
export type PauseStatus = 'Active' | 'Paused';

export interface GateState {
  readonly phase: GatePhase;
  /** Required_Parts of the launched App. Parts of undeclared landmarkers are never in this list (Req 7.2). */
  readonly required: readonly RequiredPartName[];
  /** True when the App offers a path that needs no camera. */
  readonly nonCameraPath: boolean;
  /** Timestamp when continuous not-good input began, or null. Only used in Active. */
  readonly lowSince: number | null;
  /** Timestamp when the current continuous good run began, or null. Used in Calibrating and Paused. */
  readonly holdSince: number | null;
  /**
   * Required_Parts given by `setRequired` during Calibrating. The calibration check keeps the list in `required` until calibration is done; then this
   * list replaces it (a learner calibrates on the App's own list, and the first item's list applies once the lesson is Active).
   */
  readonly pendingRequired?: readonly RequiredPartName[];
  /**
   * True for an App that declares no landmarkers: the gate starts Active and never leaves it, so there is no
   * camera, no Calibration and no Tracking_Loss (Req 1.4, 1.5). Absent for every other App.
   */
  readonly cameraless?: true;
}

export type GateInput =
  | { readonly kind: 'launch'; readonly needsTracking: boolean; readonly required: readonly RequiredPartName[]; readonly nonCameraPath: boolean }
  | { readonly kind: 'confirmCamera' }
  | { readonly kind: 'cameraGranted' }
  | { readonly kind: 'cameraDenied' }
  | { readonly kind: 'noCamera' }
  | {
      readonly kind: 'frame';
      readonly t: number;
      readonly parts: Readonly<Record<RequiredPartName, PartStatus>>;
      readonly confidence: number;
      readonly normalisable: boolean;
    }
  | { readonly kind: 'tick'; readonly t: number }
  /** The Required_Parts of the current item changed. It is not a frame: no timer of the old list carries over, and nothing is emitted. */
  | { readonly kind: 'setRequired'; readonly required: readonly RequiredPartName[] }
  | { readonly kind: 'leave' };

export type GateEffect =
  | { readonly type: 'showExplanation' }
  | { readonly type: 'requestPermission' }
  | { readonly type: 'startTracker' }
  | { readonly type: 'showUnavailable'; readonly reason: 'denied' | 'no-camera'; readonly offerNonCameraPath: boolean }
  /** The frame just given to the gate may go to consumers. */
  | { readonly type: 'deliver'; readonly t: number }
  /** Calibration complete. */
  | { readonly type: 'ready' }
  /** Reset the Interpreter gesture and clear attempt buffers. */
  | { readonly type: 'pause' }
  /** Restart the current attempt. */
  | { readonly type: 'resume' }
  | { readonly type: 'announce'; readonly message: string }
  | { readonly type: 'stopCamera' };

export interface GateResult {
  readonly state: GateState;
  readonly effects: readonly GateEffect[];
}

export function initialGate(): GateState {
  return { phase: 'Idle', required: [], nonCameraPath: false, lowSince: null, holdSince: null };
}

/**
 * The gate an App starts with. An empty `landmarkers` list gives the cameraless gate, created `Active`: it
 * never enters Explaining, Calibrating or Paused, ignores frames and ticks, emits no `startTracker`, and the
 * watchdog has nothing to do. Any other list gives the ordinary initial gate; launch it with `launch` as before.
 */
export function initialGateFor(landmarkers: readonly LandmarkerName[]): GateState {
  if (landmarkers.length > 0) return initialGate();
  return { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null, cameraless: true };
}

/** Pause_Status: Paused only in the Paused phase (Req 7.9, 7.10). */
export function pauseStatus(state: GateState): PauseStatus {
  return state.phase === 'Paused' ? 'Paused' : 'Active';
}

/**
 * Good: every Required_Part detected and confidence at or above the threshold. A held part (a hand kept from an earlier frame) is
 * detected, so it keeps an Active lesson going through a short dropout; calibration and resume pass `allowHeld = false`, because
 * they must rest on real detections (hand-overlap-tracking, requirement 2.3).
 */
export function isGoodFrame(
  required: readonly RequiredPartName[],
  parts: Readonly<Record<RequiredPartName, PartStatus>>,
  confidence: number,
  allowHeld = true,
): boolean {
  if (required.length === 0 || isLowConfidence(confidence) || Number.isNaN(confidence)) return false;
  return required.every((name) => parts[name].detected && (allowHeld || parts[name].held !== true));
}

const NONE: readonly GateEffect[] = [];
const unchanged = (state: GateState): GateResult => ({ state, effects: NONE });

/**
 * Pure reducer. Time comes only from input timestamps. Inputs that do not apply in the current
 * phase are ignored. `deliver` is produced only for a good, normalisable frame in Active.
 */
export function gateStep(state: GateState, input: GateInput): GateResult {
  if (state.cameraless === true) {
    // No camera to stop, and nothing else changes the cameraless gate.
    if (input.kind === 'leave' && state.phase !== 'Stopped') return { state: { ...state, phase: 'Stopped' }, effects: NONE };
    return unchanged(state);
  }
  if (input.kind === 'leave') {
    if (state.phase === 'Stopped') return unchanged(state);
    return { state: { ...state, phase: 'Stopped', lowSince: null, holdSince: null }, effects: [{ type: 'stopCamera' }] };
  }

  if (input.kind === 'setRequired') {
    if (input.required.length === 0) return unchanged(state); // an empty list means "never good", so it is not a list an item can ask for
    switch (state.phase) {
      case 'Explaining':
        return { state: { ...state, required: [...input.required], lowSince: null, holdSince: null }, effects: NONE };
      case 'Calibrating': {
        const { pendingRequired: _old, ...rest } = state;
        return { state: { ...rest, pendingRequired: [...input.required] }, effects: NONE };
      }
      case 'Active':
      case 'Paused':
        return { state: { ...state, required: [...input.required], lowSince: null, holdSince: null }, effects: NONE };
      default:
        return unchanged(state); // Idle and Stopped
    }
  }

  switch (state.phase) {
    case 'Idle':
      if (input.kind !== 'launch') return unchanged(state);
      if (!input.needsTracking) {
        return { state: { ...state, phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null }, effects: NONE };
      }
      return {
        state: { phase: 'Explaining', required: input.required, nonCameraPath: input.nonCameraPath, lowSince: null, holdSince: null },
        effects: [{ type: 'showExplanation' }],
      };

    case 'Explaining':
      switch (input.kind) {
        case 'confirmCamera':
          return { state, effects: [{ type: 'requestPermission' }] };
        case 'cameraGranted':
          return { state: { ...state, phase: 'Calibrating', holdSince: null }, effects: [{ type: 'startTracker' }] };
        case 'cameraDenied':
        case 'noCamera':
          return {
            state: { ...state, phase: 'Idle' },
            effects: [{ type: 'showUnavailable', reason: input.kind === 'cameraDenied' ? 'denied' : 'no-camera', offerNonCameraPath: state.nonCameraPath }],
          };
        default:
          return unchanged(state);
      }

    case 'Calibrating': {
      if (input.kind === 'tick') return state.holdSince === null ? unchanged(state) : { state: { ...state, holdSince: null }, effects: NONE };
      if (input.kind !== 'frame') return unchanged(state);
      if (!isGoodFrame(state.required, input.parts, input.confidence, false)) {
        return state.holdSince === null ? unchanged(state) : { state: { ...state, holdSince: null }, effects: NONE };
      }
      const holdSince = state.holdSince ?? input.t;
      if (input.t - holdSince >= CALIBRATION_HOLD_DURATION_MS) {
        const { pendingRequired, ...rest } = state;
        return { state: { ...rest, ...(pendingRequired ? { required: pendingRequired } : {}), phase: 'Active', lowSince: null, holdSince: null }, effects: [{ type: 'ready' }] };
      }
      return { state: { ...state, holdSince }, effects: NONE };
    }

    case 'Active': {
      if (input.kind !== 'frame' && input.kind !== 'tick') return unchanged(state);
      const good = input.kind === 'frame' && isGoodFrame(state.required, input.parts, input.confidence);
      if (good) {
        const next = state.lowSince === null ? state : { ...state, lowSince: null };
        return { state: next, effects: input.normalisable ? [{ type: 'deliver', t: input.t }] : NONE };
      }
      const lowSince = state.lowSince ?? input.t;
      if (input.t - lowSince > LOSS_DEBOUNCE_WINDOW_MS) {
        return {
          state: { ...state, phase: 'Paused', lowSince: null, holdSince: null },
          effects: [{ type: 'pause' }, { type: 'announce', message: PAUSE_MESSAGE }],
        };
      }
      return { state: { ...state, lowSince }, effects: NONE };
    }

    case 'Paused': {
      if (input.kind === 'tick') return state.holdSince === null ? unchanged(state) : { state: { ...state, holdSince: null }, effects: NONE };
      if (input.kind !== 'frame') return unchanged(state);
      if (!isGoodFrame(state.required, input.parts, input.confidence, false)) {
        return state.holdSince === null ? unchanged(state) : { state: { ...state, holdSince: null }, effects: NONE };
      }
      const holdSince = state.holdSince ?? input.t;
      if (input.t - holdSince >= RESUME_HOLD_DURATION_MS) {
        return {
          state: { ...state, phase: 'Active', lowSince: null, holdSince: null },
          effects: [{ type: 'resume' }, { type: 'announce', message: RESUME_MESSAGE }],
        };
      }
      return { state: { ...state, holdSince }, effects: NONE };
    }

    case 'Stopped':
      return unchanged(state);
  }
}

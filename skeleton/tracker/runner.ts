import { gateStep, initialGate, type GateEffect, type GateInput, type GateState } from '../gate/gate';
import type { LandmarkFrame, NormalisationMode, NormalisedFrame } from '../types/frame';
import { normalise } from './normalise';

/** What consumers receive: the Raw_Frame together with the Normalised_Frame computed from it (Req 1.7, 5.2). */
export interface DeliveredFrame {
  readonly raw: LandmarkFrame;
  readonly normalised: NormalisedFrame;
}

export interface GateRunnerDeps {
  readonly mode: NormalisationMode;
  readonly onDeliver: (frame: DeliveredFrame) => void;
  /** Every other effect: pause, resume, ready, announce, stopCamera and so on. */
  readonly onEffect: (effect: GateEffect, state: GateState) => void;
}

export interface GateRunner {
  state(): GateState;
  /** Feeds a non-frame input (launch, confirmCamera, cameraGranted, cameraDenied, noCamera, tick, leave). */
  dispatch(input: Exclude<GateInput, { kind: 'frame' }>): void;
  /** Feeds a Raw_Frame: normalises it, runs the gate, and delivers it only if the gate says so. */
  frame(raw: LandmarkFrame): void;
}

/**
 * Connects the Tracker to the pure session gate. A frame reaches consumers only through the gate's
 * `deliver` effect, and only when it is normalisable, so low-confidence, lost, paused and
 * non-normalisable frames never get past this point.
 */
export function createGateRunner(deps: GateRunnerDeps): GateRunner {
  let state = initialGate();
  const apply = (input: GateInput, raw?: LandmarkFrame, normalised?: NormalisedFrame): void => {
    const result = gateStep(state, input);
    state = result.state;
    for (const effect of result.effects) {
      if (effect.type === 'deliver') {
        if (raw && normalised) deps.onDeliver({ raw, normalised });
      } else deps.onEffect(effect, state);
    }
  };
  return {
    state: () => state,
    dispatch: (input) => apply(input),
    frame(raw) {
      const n = normalise(raw, deps.mode);
      apply({ kind: 'frame', t: raw.t, parts: raw.parts, confidence: raw.confidence, normalisable: n.ok }, raw, n.ok ? n.frame : undefined);
    },
  };
}

import { RECORDING_FRAME_RATE_HZ } from '../constants';
import type { NormalisedFrame } from '../types/frame';

export interface CollectorState {
  /** 'idle' before start and after completion; 'collecting' while a window is open; 'paused' while the gate is paused. */
  readonly phase: 'idle' | 'collecting' | 'paused';
  readonly startedAt: number | null;
  readonly nextSampleAt: number | null;
  readonly frames: readonly NormalisedFrame[];
}

export type CollectorInput =
  | { readonly kind: 'start'; readonly t: number }
  | { readonly kind: 'frame'; readonly t: number; readonly frame: NormalisedFrame }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume'; readonly t: number };

export interface CollectorResult {
  readonly state: CollectorState;
  /** Present once, when the window has elapsed. The caller then calls the Checker once. */
  readonly complete?: readonly NormalisedFrame[];
}

export interface CollectorConfig {
  readonly windowMs: number;
  /** Default RECORDING_FRAME_RATE_HZ. */
  readonly sampleHz?: number;
}

export const IDLE_COLLECTOR: CollectorState = { phase: 'idle', startedAt: null, nextSampleAt: null, frames: [] };

const open = (t: number): CollectorState => ({ phase: 'collecting', startedAt: t, nextSampleAt: t, frames: [] });

/**
 * Attempt collector (pure reducer). After `start`, it samples delivered frames at the sample rate
 * for the window, then reports the frames once. `pause` clears the buffer; `resume` restarts the
 * attempt from scratch (Req 7.6). Frames received while idle or paused are ignored. Frames are
 * never judged mid-window.
 */
export function collectorStep(state: CollectorState, input: CollectorInput, config: CollectorConfig): CollectorResult {
  const period = 1000 / (config.sampleHz ?? RECORDING_FRAME_RATE_HZ);
  switch (input.kind) {
    case 'start':
      return { state: open(input.t) };
    case 'pause':
      return state.phase === 'collecting' ? { state: { ...IDLE_COLLECTOR, phase: 'paused' } } : { state };
    case 'resume':
      return state.phase === 'paused' ? { state: open(input.t) } : { state };
    case 'frame': {
      if (state.phase !== 'collecting' || state.startedAt === null || state.nextSampleAt === null) return { state };
      let frames = state.frames;
      let nextSampleAt = state.nextSampleAt;
      if (input.t >= nextSampleAt) {
        frames = [...frames, input.frame];
        nextSampleAt += period;
        while (nextSampleAt <= input.t) nextSampleAt += period;
      }
      if (input.t - state.startedAt >= config.windowMs) return { state: IDLE_COLLECTOR, complete: frames };
      return { state: { ...state, frames, nextSampleAt } };
    }
  }
}

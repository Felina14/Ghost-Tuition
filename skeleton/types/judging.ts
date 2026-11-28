import type { LandmarkFrame, NormalisedFrame } from './frame';

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

export type CheckStatus = 'correct' | 'mistake' | 'uncertain';

export interface MistakeEvent {
  readonly code: string;
  readonly bodyPart: string;
  readonly expected: string;
  readonly actual: string;
  readonly hint: string;
}

export type CheckResult =
  | { readonly status: 'correct' }
  | { readonly status: 'uncertain' }
  | { readonly status: 'mistake'; readonly mistake: MistakeEvent };

export interface Checker<TTarget> {
  /** Pure and deterministic. */
  check(frames: readonly NormalisedFrame[], target: TTarget): CheckResult;
}

/** payload is a plain serialisable object. */
export interface AppEvent {
  readonly type: string;
  readonly payload: JsonObject;
}

export type InterpreterInput =
  | { readonly kind: 'frame'; readonly t: number; readonly normalised: NormalisedFrame; readonly raw: LandmarkFrame }
  | { readonly kind: 'key'; readonly t: number; readonly key: string };

/** A pure reducer: reads no clock, camera, network or audio. All timing comes from input.t. */
export interface Interpreter<S> {
  /** Declared at registration. */
  readonly eventTypes: readonly string[];
  /** Fresh state, no in-progress gesture. */
  initial(): S;
  step(state: S, input: InterpreterInput): { readonly state: S; readonly events: readonly AppEvent[] };
  inProgress(state: S): boolean;
  /** Drops the in-progress gesture, keeps committed state. */
  resetGesture(state: S): S;
  /** Committed (non-gesture) part, used by tests. */
  committed(state: S): JsonValue;
}

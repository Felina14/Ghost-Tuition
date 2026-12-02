import type { LandmarkFrame, NormalisedFrame } from './frame';
import type { NormalisedStrokes, Stroke } from './stroke';
import type { Transcript } from './transcript';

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

/** A required feature that could not be seen during the attempt, for the "I couldn't see your ..." notice. */
export interface UnseenFeature {
  /** The feature's name, as the checker calls it. */
  readonly feature: string;
  /** What the learner would call it, for example "right hand". */
  readonly bodyPart: string;
}

export type CheckResult =
  | { readonly status: 'correct' }
  /** `unseen` is set when the result is uncertain because required features were not visible. It is not a mistake. */
  | { readonly status: 'uncertain'; readonly unseen?: readonly UnseenFeature[] }
  | { readonly status: 'mistake'; readonly mistake: MistakeEvent };

/** The kinds of input a Checker can judge: landmark frames, normalised strokes or a transcript. */
export type InputSlot = 'frame' | 'stroke' | 'transcript';

/** What a Checker receives for each slot. */
export interface InputBySlot {
  readonly frame: readonly NormalisedFrame[];
  readonly stroke: NormalisedStrokes;
  readonly transcript: Transcript;
}

export interface Checker<TTarget, TSlot extends InputSlot = 'frame'> {
  /**
   * Declares that the checker judges through the feature helpers and never reads hand landmarks from flagged frames itself.
   * Without it, a window containing a held, overlapping or duplicate-label hand is `uncertain` without calling the checker.
   */
  readonly occlusionAware?: true;
  /** Pure and deterministic. */
  check(input: InputBySlot[TSlot], target: TTarget): CheckResult;
}

/** payload is a plain serialisable object. */
export interface AppEvent {
  readonly type: string;
  readonly payload: JsonObject;
}

export type InterpreterInput =
  | { readonly kind: 'frame'; readonly t: number; readonly normalised: NormalisedFrame; readonly raw: LandmarkFrame }
  /** A key went down. `repeat` is set for an operating-system auto-repeat, which an Interpreter should ignore. */
  | { readonly kind: 'key'; readonly t: number; readonly key: string; readonly repeat?: true }
  /** A key came up, or the window lost focus while it was held. */
  | { readonly kind: 'key-up'; readonly t: number; readonly key: string }
  | { readonly kind: 'stroke'; readonly t: number; readonly stroke: Stroke }
  | { readonly kind: 'attempt-end'; readonly t: number }
  | { readonly kind: 'transcript'; readonly t: number; readonly transcript: Transcript }
  /**
   * Time passed: `dt` seconds since the previous tick. An App that declares `realtime` in its manifest has its work view send these while the lesson
   * is Active, so an Interpreter can move a game on without a camera frame. The Interpreter reads no clock: `dt` and `t` are all the time it knows.
   */
  | { readonly kind: 'tick'; readonly t: number; readonly dt: number }
  /**
   * The item the Interpreter works on (the lesson context input). Its `target` is the Item's `target` object, unchanged; `supportLevel` is a name from the
   * manifest's `supportLevels`. `reason` is `start` (a new item), `retry` or `support` (a support change). The Skeleton sends it when a free-practice pass starts or is
   * retried. An Interpreter that does not need it ignores it, like any input it does not use.
   */
  | { readonly kind: 'context'; readonly t: number; readonly itemId: string; readonly target: JsonObject; readonly supportLevel: string; readonly reason: 'start' | 'retry' | 'support' };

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
  /** Optional. Named on or off indicators for the live readout, read only. Keys are the manifest `readout` row ids. */
  indicators?(state: S): Readonly<Record<string, boolean>>;
}

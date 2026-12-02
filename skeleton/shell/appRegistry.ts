import { registerChecker } from '../checker/registry';
import { registerInterpreter } from '../interpreter/registry';
import type { AppEvent, Checker, CheckResult, Interpreter } from '../types/judging';
import type { RecapGenerator } from '../types/recap';
import type { Item, Recording, StepContext } from '../types/lesson';
import type { FeatureSpec } from '../checker/features';
import type { DemoStep } from '../demo/model';
import type { ConfusionConfig } from '../author/confusionView';
import type { StageArt } from '../stage/art';
import type { FreeInput } from '../types/freeInput';
import type { DoorPreviewFactory } from '../types/doorPreview';

/**
 * What an App registers (Req 25.1). An App is its lesson.json plus this: a Checker or an
 * Interpreter, and whether it can be used without the camera. The Skeleton does the rest.
 */
export interface AppRegistration<TTarget = unknown, TState = unknown> {
  /**
   * Judges attempts from frames. `targetFor` finds what to compare an item with. `takes` are the item's reference recordings, parsed, in the
   * order of `item.recordings` (or the one `recording`); a take that could not be loaded is left out. `paths[i]` is the manifest path of `takes[i]`, a stable name for it. A `targetFor` that takes only the item still works.
   */
  readonly checker?: { readonly checker: Checker<TTarget>; targetFor(item: Item, takes: readonly Recording[], paths: readonly string[]): TTarget };
  /**
   * Judges a normalised stroke attempt (touch or air-pen). Registered in the `stroke` slot. For an Item with ordered steps, `targetFor` also
   * receives the `StepContext` of the step being judged (an Item without steps is called with the item alone, as before).
   */
  readonly strokeChecker?: { readonly checker: Checker<TTarget, 'stroke'>; targetFor(item: Item, ctx?: StepContext): TTarget };
  /** Judges a spoken or typed answer. Registered in the `transcript` slot. The Transcript is an input, never a verdict. */
  readonly transcriptChecker?: { readonly checker: Checker<TTarget, 'transcript'>; targetFor(item: Item, ctx?: StepContext): TTarget };
  /** Shapes the end-of-lesson recap text. Pure; optional. The Skeleton builds a default when it is absent. */
  readonly recap?: RecapGenerator;
  /** Turns frames and keys into App_Events. */
  readonly interpreter?: Interpreter<TState>;
  /** The App's rule that turns a validated App_Event into a Check_Result (or null when it does not end an attempt). */
  readonly onAppEvent?: (event: AppEvent, item: Item | null, ctx?: StepContext) => CheckResult | null;
  /**
   * Optional. The text the coach says and captions when a step starts, on a retry, and when the learner asks to hear it again. Pure and
   * output only: it never decides a result. `null` or a failure falls back to the manifest text.
   */
  readonly promptFor?: (item: Item, ctx: StepContext) => string | null;
  /**
   * Optional. The text the coach says and captions for an App_Event (for example what was read). Pure and output only: it never decides a
   * result. `null` or a failure says nothing.
   */
  readonly noticeFor?: (event: AppEvent, item: Item | null, ctx?: StepContext) => string | null;
  /**
   * The features the App's checker judges for an item (see `judgeFeatures`). Optional. With it, the Skeleton can tell from the item's
   * recording which of them can be graded (`gradeability`): Author Mode warns the author, and the learner is told what cannot be checked.
   */
  readonly features?: (item: Item) => readonly FeatureSpec[];
  /**
   * Optional. The steps of a generated demonstration for an item, built from the lesson data, for an item that has no recording (an animated board, the dots of a
   * letter). Pure and output only: it never decides a result. `null` means nothing to add; a throw or an invalid list is reported and the Skeleton falls back to
   * what the item's own data gives. A recording that loaded always wins.
   */
  readonly demonstrate?: (item: Item) => readonly DemoStep[] | null;
  /**
   * Optional. Lets Author_Mode list the items of this App whose takes are too alike: the landmarks to compare on and the distance at or below which a pair is
   * too alike. Advice only; it changes nothing.
   */
  readonly confusion?: ConfusionConfig;
  /** True when the App can be used without the camera, for example with the keyboard (Req 2.3, 23.4). */
  readonly nonCameraPath?: boolean;
  /**
   * Optional. Lets the learner start a one-off practice item from what they type or say (a free-practice pass). `resolve` turns the text into an Item or a
   * message; the Skeleton demonstrates the item, judges it with the App's Interpreter and `onAppEvent`, and never changes Lesson_State, progress, stars, the
   * recap or the practice log for it. Needs an Interpreter.
   */
  readonly freeInput?: FreeInput;
  /** Optional. App-specific art for the lesson stage: a demonstration overlay and where mistake targets are. Output only; it never decides a result. */
  readonly stageArt?: StageArt;
  /** Optional. The live, playable preview inside this App's door on the Hub. The Skeleton starts it when the door opens and stops it when it closes. Output only; it never decides a result. */
  readonly doorPreview?: DoorPreviewFactory;
}

const registrations = new Map<string, AppRegistration<never, never>>();

/**
 * Registers an App's code under its lesson.json id. A duplicate id is rejected with an error naming
 * it. A Checker (one per input slot) or Interpreter is also stored in its own registry under the same id.
 */
export function registerApp<TTarget, TState>(appId: string, registration: AppRegistration<TTarget, TState>): void {
  if (registrations.has(appId)) throw new Error(`An app is already registered under "${appId}"`);
  if (registration.checker) registerChecker(appId, registration.checker.checker);
  if (registration.strokeChecker) registerChecker(appId, registration.strokeChecker.checker, 'stroke');
  if (registration.transcriptChecker) registerChecker(appId, registration.transcriptChecker.checker, 'transcript');
  if (registration.interpreter) registerInterpreter(appId, registration.interpreter);
  registrations.set(appId, registration as unknown as AppRegistration<never, never>);
}

export function getAppRegistration(appId: string): AppRegistration | undefined {
  return registrations.get(appId) as AppRegistration | undefined;
}

/** True when the App registered a path that needs no camera. */
export function hasNonCameraPath(appId: string): boolean {
  return getAppRegistration(appId)?.nonCameraPath === true;
}

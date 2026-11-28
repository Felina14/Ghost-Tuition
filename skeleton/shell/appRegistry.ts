import { registerChecker } from '../checker/registry';
import { registerInterpreter } from '../interpreter/registry';
import type { AppEvent, Checker, CheckResult, Interpreter } from '../types/judging';
import type { Item } from '../types/lesson';

/**
 * What an App registers (Req 25.1). An App is its lesson.json plus this: a Checker or an
 * Interpreter, and whether it can be used without the camera. The Skeleton does the rest.
 */
export interface AppRegistration<TTarget = unknown, TState = unknown> {
  /** Judges attempts from frames. `targetFor` finds what to compare an item with, for example its reference recording. */
  readonly checker?: { readonly checker: Checker<TTarget>; targetFor(item: Item): TTarget };
  /** Turns frames and keys into App_Events. */
  readonly interpreter?: Interpreter<TState>;
  /** The App's rule that turns a validated App_Event into a Check_Result (or null when it does not end an attempt). */
  readonly onAppEvent?: (event: AppEvent, item: Item | null) => CheckResult | null;
  /** True when the App can be used without the camera, for example with the keyboard (Req 2.3, 23.4). */
  readonly nonCameraPath?: boolean;
}

const registrations = new Map<string, AppRegistration<never, never>>();

/**
 * Registers an App's code under its lesson.json id. A duplicate id is rejected with an error naming
 * it. A Checker or Interpreter is also stored in its own registry under the same id.
 */
export function registerApp<TTarget, TState>(appId: string, registration: AppRegistration<TTarget, TState>): void {
  if (registrations.has(appId)) throw new Error(`An app is already registered under "${appId}"`);
  if (registration.checker) registerChecker(appId, registration.checker.checker);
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

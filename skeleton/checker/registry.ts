import type { Checker } from '../types/judging';

export interface CheckerRegistry {
  register(appId: string, checker: Checker<never>): void;
  get(appId: string): Checker<never> | undefined;
  has(appId: string): boolean;
}

/** Creates an isolated registry (tests use one per case). */
export function createCheckerRegistry(): CheckerRegistry {
  const map = new Map<string, Checker<never>>();
  return {
    register(appId, checker) {
      if (map.has(appId)) throw new Error(`A checker is already registered for "${appId}"`);
      map.set(appId, checker);
    },
    get: (appId) => map.get(appId),
    has: (appId) => map.has(appId),
  };
}

const defaultRegistry = createCheckerRegistry();

/** Stores a Checker under the App id. A duplicate id is rejected with an error naming it (Req 11.2, 11.3). */
export function registerChecker<TTarget>(appId: string, checker: Checker<TTarget>): void {
  defaultRegistry.register(appId, checker as unknown as Checker<never>);
}

export function getChecker(appId: string): Checker<never> | undefined {
  return defaultRegistry.get(appId);
}

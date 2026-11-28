import type { Checker, InputSlot } from '../types/judging';

export interface CheckerRegistry {
  /** `slot` is the kind of input the Checker judges. It defaults to `frame`, so existing calls are unchanged. */
  register(appId: string, checker: Checker<never, InputSlot>, slot?: InputSlot): void;
  get(appId: string, slot?: InputSlot): Checker<never, InputSlot> | undefined;
  has(appId: string, slot?: InputSlot): boolean;
}

const keyOf = (appId: string, slot: InputSlot): string => `${slot}\u0000${appId}`;

/** Creates an isolated registry (tests use one per case). */
export function createCheckerRegistry(): CheckerRegistry {
  const map = new Map<string, Checker<never, InputSlot>>();
  return {
    register(appId, checker, slot = 'frame') {
      const key = keyOf(appId, slot);
      if (map.has(key)) throw new Error(`A checker is already registered for "${appId}" in the "${slot}" slot`);
      map.set(key, checker);
    },
    get: (appId, slot = 'frame') => map.get(keyOf(appId, slot)),
    has: (appId, slot = 'frame') => map.has(keyOf(appId, slot)),
  };
}

const defaultRegistry = createCheckerRegistry();

/**
 * Stores a Checker under the App id and the input slot it judges. A duplicate (id, slot) is rejected with an
 * error naming both (Req 11.2, 11.3, 9.5). The slot defaults to `frame`.
 */
export function registerChecker<TTarget, TSlot extends InputSlot = 'frame'>(appId: string, checker: Checker<TTarget, TSlot>, slot?: TSlot): void {
  defaultRegistry.register(appId, checker as unknown as Checker<never, InputSlot>, slot ?? 'frame');
}

export function getChecker(appId: string, slot: InputSlot = 'frame'): Checker<never, InputSlot> | undefined {
  return defaultRegistry.get(appId, slot);
}

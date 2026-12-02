import { LEAN_MOTION_STORAGE_KEY } from '../constants';
import { applyMotion } from '../ui/motion';

export type MotionState = 'on' | 'off';

/** Pure. Motion is off whenever the device asks for reduced motion, or the learner turned it off. The learner can never turn it on against the device setting. */
export function resolveMotion(reducedMotion: boolean, userOn: boolean): MotionState {
  return reducedMotion || !userOn ? 'off' : 'on';
}

/** The part of `localStorage` the store uses. Any method may throw (private mode, quota). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MotionStore {
  get(): MotionState;
  /** Calls `fn` after every change of the resolved state. Returns the unsubscribe function. */
  subscribe(fn: (s: MotionState) => void): () => void;
  /** The learner's own choice. Ignored in effect while reduced motion is on, but remembered. */
  setUser(on: boolean): void;
  /** The device setting, from `watchMotion`. */
  setReduced(reduced: boolean): void;
  userOn(): boolean;
  /** False while the device asks for reduced motion: the toggle can then only show "off". */
  canTurnOn(): boolean;
}

export interface MotionStoreOptions {
  /** The current `prefers-reduced-motion: reduce` value. */
  readonly reduced: boolean;
  /** Where the choice is saved. Without it the choice lives in memory only. */
  readonly storage?: StorageLike;
  /** The document whose `<html data-motion>` and loop classes follow the state. Without it only the store changes. */
  readonly doc?: Document;
}

/**
 * One motion setting for the whole page (lean-ui design, "Motion"). It sets `<html data-motion="on|off">`, puts the
 * loop classes of characters on or off through `applyMotion`, and saves the learner's choice under
 * `LEAN_MOTION_STORAGE_KEY`. A storage error is ignored and the choice stays in memory.
 */
export function createMotionStore(opts: MotionStoreOptions): MotionStore {
  let reduced = opts.reduced;
  let user = true;
  try {
    user = opts.storage?.getItem(LEAN_MOTION_STORAGE_KEY) !== 'off';
  } catch {
    user = true;
  }
  let state = resolveMotion(reduced, user);
  const listeners = new Set<(s: MotionState) => void>();

  const paint = (): void => {
    if (!opts.doc) return;
    opts.doc.documentElement.dataset['motion'] = state;
    applyMotion(opts.doc, state === 'off');
  };
  const update = (): void => {
    const next = resolveMotion(reduced, user);
    if (next === state) return;
    state = next;
    paint();
    for (const fn of [...listeners]) fn(state);
  };
  paint();

  return {
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    setUser(on) {
      user = on;
      try {
        opts.storage?.setItem(LEAN_MOTION_STORAGE_KEY, on ? 'on' : 'off');
      } catch {
        // Private mode or a full store: the choice stays in memory.
      }
      update();
    },
    setReduced(r) {
      reduced = r;
      update();
    },
    userOn: () => user,
    canTurnOn: () => !reduced,
  };
}

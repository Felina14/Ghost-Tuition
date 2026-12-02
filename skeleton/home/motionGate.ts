import type { MotionStore } from '../ambient/motion';

/** The part of `document` the gate uses. */
export interface VisibilityDoc {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface MotionGate {
  /** True only when the device does not ask for reduced motion, the Motion toggle is on, and the tab is visible. */
  allowed(): boolean;
  /** Calls `fn` after every change of `allowed()`. Returns the unsubscribe function. */
  subscribe(fn: (allowed: boolean) => void): () => void;
  /**
   * The frame rate stayed too low: ambient motion goes off until the learner switches Motion on again (the performance governor, Req 11.5). A change
   * of the Motion toggle clears it, since that is the learner's own choice.
   */
  setSlow(slow: boolean): void;
  /** Stops listening to the store and the document. */
  destroy(): void;
}

/** One boolean for the whole Home (home-alive design, "Motion gate"): every piece asks it and none decides motion on its own. */
export function createMotionGate(store: MotionStore, doc: VisibilityDoc): MotionGate {
  let slow = false;
  const compute = (): boolean => store.get() === 'on' && doc.visibilityState !== 'hidden' && !slow;
  let last = compute();
  const listeners = new Set<(allowed: boolean) => void>();
  const update = (): void => {
    const now = compute();
    if (now === last) return;
    last = now;
    [...listeners].forEach((fn) => fn(now));
  };
  const offStore = store.subscribe(() => {
    slow = false;
    update();
  });
  doc.addEventListener('visibilitychange', update);
  return {
    allowed: compute,
    setSlow(v) {
      slow = v;
      update();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    destroy() {
      offStore();
      doc.removeEventListener('visibilitychange', update);
      listeners.clear();
    },
  };
}

/** The part of an element `applyGate` writes. */
export interface DatasetTarget {
  readonly dataset: Record<string, string | undefined>;
}

/** Marks the Home root `data-motion="on|off"`. The stylesheet puts every animation and transition under `[data-motion="on"]`. */
export function applyGate(root: DatasetTarget, allowed: boolean): void {
  root.dataset['motion'] = allowed ? 'on' : 'off';
}

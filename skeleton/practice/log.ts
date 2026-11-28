import type { AttemptObserver, AttemptRecord, PracticeClock, PracticeOutcome } from './types';

export interface PracticeLog extends AttemptObserver {
  records(): readonly AttemptRecord[];
  /** Forgets the records. The attempt timing carries on. */
  clear(): void;
  /** True when the log holds its cap and has stopped adding. */
  full(): boolean;
  /** Calls `listener` after every change. Returns how to stop. */
  subscribe(listener: () => void): () => void;
}

/**
 * The practice recorder (Req 21.3, 21.4, 21.10). It keeps its records in memory only and never writes to storage or the network.
 * Times for the attempt come from the `t` the controller gives, on the Clock's base; only `timestamp` comes from `clock.epoch()`.
 * An attempt starts when an Item attempt starts (a retry too) or when the previous result was recorded, whichever is later.
 * At `cap` records it stops adding and never drops an earlier one. Every number it stores is a whole number.
 */
export function createPracticeLog(clock: PracticeClock, cap: number): PracticeLog {
  const limit = Math.max(0, Math.floor(cap));
  let rows: AttemptRecord[] = [];
  let start: number | null = null;
  let lastResult: number | null = null;
  let losses = 0;
  const listeners = new Set<() => void>();
  const changed = (): void => listeners.forEach((l) => l());
  const whole = (n: number): number => Math.max(0, Math.round(n));

  return {
    attemptStarted(_itemId, t) {
      start = lastResult !== null ? Math.max(t, lastResult) : t;
      losses = 0;
    },
    trackingLoss() {
      losses += 1;
    },
    result(itemId: string, outcome: PracticeOutcome, t: number) {
      const began = start ?? lastResult ?? t;
      if (rows.length < limit) {
        rows = [
          ...rows,
          { itemId, verdict: outcome.verdict, mistakeCode: outcome.verdict === 'mistake' ? outcome.mistakeCode : '', trackingLossCount: losses, durationMs: whole(t - began), timestamp: whole(clock.epoch()) },
        ];
        changed();
      }
      // The next attempt starts at this result unless a new attempt start comes later.
      lastResult = t;
      start = t;
      losses = 0;
    },
    records: () => rows,
    clear() {
      rows = [];
      changed();
    },
    full: () => rows.length >= limit,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

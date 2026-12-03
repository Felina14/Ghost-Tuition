// What an observer of the lesson hears (attempt starts, pauses, results, skips). Types only, generic: the Skeleton keeps no log of its own.
// An App's `extras` may add an observer to the session; the session calls it after the Lesson_Engine has acted and ignores what it does.

/** What an observer is told about a result: the verdict and the mistake code, nothing else (no answers, strokes or text). */
export interface AttemptOutcome {
  readonly verdict: 'correct' | 'mistake' | 'uncertain';
  /** The Mistake_Event code for a `mistake`, otherwise an empty string. */
  readonly mistakeCode: string;
}

/**
 * A read-only observer of the lesson. The session controller calls it after the Lesson_Engine has taken a Check_Result.
 * It returns nothing, so it cannot influence judging. Times are on the same base as the controller's `now`.
 */
export interface AttemptObserver {
  attemptStarted(itemId: string, t: number): void;
  /** The lesson was paused (the learner pressed Pause). */
  trackingLoss(t: number): void;
  result(itemId: string, outcome: AttemptOutcome, t: number): void;
  /** The learner skipped (abandoned) the Item. Optional: an observer that does not care about skips leaves it out. */
  itemAbandoned?(itemId: string, t: number): void;
}

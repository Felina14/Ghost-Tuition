// Practice-test mode types (the practice-test spec, design.md, "Practice-test mode"). Readonly and serialisable; no `any`.
import type { AttemptObserver, AttemptOutcome, Clock } from '../../../skeleton/index';

export type { AttemptObserver };

export type Verdict = 'correct' | 'mistake' | 'uncertain';

/** One row of the practice log. These six fields are the whole record: nothing about landmarks, audio, text, strokes or answers. */
export interface AttemptRecord {
  readonly itemId: string;
  readonly verdict: Verdict;
  /** The Mistake_Event code for a `mistake`, otherwise an empty string. */
  readonly mistakeCode: string;
  /** Tracking_Loss declarations between the start of the attempt and its result. */
  readonly trackingLossCount: number;
  /** Result time minus attempt start, from the Clock, paused time included. Whole milliseconds. */
  readonly durationMs: number;
  /** Clock epoch milliseconds at the result. */
  readonly timestamp: number;
}

export interface PracticeTally {
  readonly attempts: number;
  readonly correct: number;
  readonly mistake: number;
  readonly uncertain: number;
}

/** The JSON export. */
export interface PracticeFile {
  readonly version: 1;
  readonly appId: string;
  readonly records: readonly AttemptRecord[];
}

/** What the log is told about a result: the verdict and the mistake code, nothing else (privacy, Req 21.9). */
export type PracticeOutcome = AttemptOutcome;

/** A Clock that can also give epoch milliseconds, for the `timestamp` of a record. */
export interface PracticeClock extends Clock {
  epoch(): number;
}

export type ParseOutcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

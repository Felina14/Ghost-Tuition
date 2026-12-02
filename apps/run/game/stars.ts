import { CLEAN_MAX_HITS, START_LIVES } from './constants';

/** Most stars one run earns. */
export const MAX_RUN_STARS = 3;

/** What a finished run recorded, as the Interpreter reports it: whether the goal was reached, the hits taken and the lives left. */
export interface RunAttempt {
  readonly reachedGoal: boolean;
  readonly hits: number;
  readonly lives: number;
}

/**
 * Stars for one run (Req 5.6). Pure: 0 when the run ended with no lives left (or did not reach the goal), 3 for the goal reached with no hits,
 * 2 with up to CLEAN_MAX_HITS hits, and 1 for reaching the goal with more. A value that is not a number counts as the worst case.
 */
export function starsForRun(a: RunAttempt): 0 | 1 | 2 | 3 {
  const hits = Number.isFinite(a.hits) ? Math.max(0, Math.floor(a.hits)) : START_LIVES;
  const lives = Number.isFinite(a.lives) ? a.lives : 0;
  if (lives <= 0 || !a.reachedGoal) return 0;
  if (hits === 0) return 3;
  if (hits <= CLEAN_MAX_HITS) return 2;
  return 1;
}

/** The stars in words, for the coach, captions and screen readers: "2 of 3 stars". */
export function starsText(stars: number): string {
  return `${stars} of ${MAX_RUN_STARS} stars`;
}

/** Reads a finished run from an App_Event payload. Missing numbers give null, so a bad event never earns stars. */
export function attemptOfPayload(p: Readonly<Record<string, unknown>>): RunAttempt | null {
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const hits = n(p['hits']);
  const lives = n(p['lives']);
  const rows = n(p['rows']);
  const goal = n(p['goal']);
  if (hits === null || lives === null || rows === null || goal === null) return null;
  return { reachedGoal: rows >= goal, hits, lives };
}

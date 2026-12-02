import { CLEAN_MAX_HITS, RUN_GOAL_ROWS, START_LIVES } from './constants';
import type { RunState } from './types';

/** What an item asks for: the seed that fixes its rows and how many rows the run lasts. */
export interface RunTarget {
  readonly seed: number;
  readonly rows: number;
}

/** The most rows an item may ask for. A run longer than this is a mistake in the lesson file, not something a child should sit through. */
export const MAX_GOAL_ROWS = 99;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Reads an item's `target`. A missing or invalid part gets its default (seed 1, RUN_GOAL_ROWS rows), so a bad target never breaks a lesson. */
export function readTarget(target: unknown): RunTarget {
  const o = typeof target === 'object' && target !== null && !Array.isArray(target) ? (target as Record<string, unknown>) : {};
  const seed = isInt(o['seed']) ? o['seed'] : 1;
  const rows = isInt(o['rows']) && o['rows'] >= 1 && o['rows'] <= MAX_GOAL_ROWS ? o['rows'] : RUN_GOAL_ROWS;
  return { seed, rows };
}

/** The seed of one attempt: the item's seed, moved on for each retry so a retry gives new rows, and the same attempt always gives the same rows. */
export function attemptSeed(base: number, attempt: number): number {
  return (base + Math.imul(attempt, 0x9e3779b1)) >>> 0;
}

/** How many rows have reached the player (and so been resolved). */
export function rowsPassed(state: RunState): number {
  return state.rowsSpawned - state.rows.length;
}

/** Hits taken: one life is lost for each hit. */
export function hitsOf(state: RunState): number {
  return START_LIVES - state.lives;
}

export type RunOutcome =
  | { readonly kind: 'clean' }
  | { readonly kind: 'failed'; readonly reason: 'lives' | 'hits' };

/**
 * How a run stands: not over (null), clean (the goal reached with at most CLEAN_MAX_HITS hits), or failed (no lives left, or the goal reached with more
 * hits than that). Pure: it reads only the run state and the goal.
 */
export function outcomeOf(state: RunState, goalRows: number): RunOutcome | null {
  if (state.status === 'ended') return { kind: 'failed', reason: 'lives' };
  if (rowsPassed(state) < goalRows) return null;
  return hitsOf(state) <= CLEAN_MAX_HITS ? { kind: 'clean' } : { kind: 'failed', reason: 'hits' };
}

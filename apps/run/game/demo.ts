import { DEMO_ROWS, READY_S } from './constants';
import { rowsPassed } from './attempt';
import { nextRowOfState, safeLane } from './spawn';
import { newRun, step } from './step';
import type { RunInput, RunLevel, RunState } from './types';

/** The seed of Bones's demo, kept apart from the player's: the same level and seed always give the same demo, which never shows the player's own rows. */
export function demoSeed(seed: number): number {
  return (seed ^ 0x5bd1e995) >>> 0;
}

/** A fresh demo run. It is a separate state: it never touches the player's run (Req 5.5). */
export function newDemo(seed: number, level: RunLevel): RunState {
  // Bones needs no "Ready... Go": his stretch starts with rows at once.
  return { ...newRun(demoSeed(seed), level), elapsed: READY_S };
}

/** What Bones does now: move one lane towards the safe lane of the next row (no move when already on it or when there is no row yet). Pure. */
export function botInput(state: RunState): RunInput {
  const row = nextRowOfState(state);
  if (row === null) return { lane: 0 };
  return { lane: Math.sign(safeLane(row) - state.lane) };
}

/** True once Bones has run the demo's rows. */
export function demoDone(state: RunState): boolean {
  return rowsPassed(state) >= DEMO_ROWS || state.status === 'ended';
}

/** One step of the demo, driven by `botInput`. Pure. */
export function demoStep(state: RunState, dt: number): ReturnType<typeof step> {
  return step(state, botInput(state), dt);
}

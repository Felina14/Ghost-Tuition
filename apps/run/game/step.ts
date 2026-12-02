import { GRACE_S, HIT_Z, INVULNERABLE_S, MAX_SPEED, READY_S, MAX_STEP_DT, ROAD_DEPTH, ROW_SPACING, SCORE_PER_UNIT, SPEED_GAIN_PER_UNIT, START_LIVES, TREASURE_POINTS } from './constants';
import { baseSpeed } from './levels';
import { toSeed } from './rng';
import { spawnRow } from './spawn';
import type { Lane, Row, RunEvent, RunInput, RunLevel, RunState, StepResult } from './types';

/** Speed at a distance: the level's base plus a slow gain, never above MAX_SPEED (Req 3.7). */
export function speedAt(level: RunLevel, distance: number): number {
  return Math.min(MAX_SPEED, baseSpeed(level) + SPEED_GAIN_PER_UNIT * distance);
}

/** A fresh run: centre lane, full lives, no rows yet. The seed fixes every row that will ever spawn (Req 3.8). */
export function newRun(seed: number, level: RunLevel): RunState {
  const s = toSeed(seed);
  return { seed: s, rngState: s, lane: 0, lives: START_LIVES, invulnerableFor: 0, score: 0, speed: speedAt(level, 0), elapsed: 0, distance: 0, nextRowAt: 0, rows: [], rowsSpawned: 0, level, status: 'running' };
}

const clampLane = (n: number): Lane => (n < -1 ? -1 : n > 1 ? 1 : n) as Lane;
/** One move per step: the sign of the request, whatever its size. NaN is no move. */
const moveOf = (n: number): -1 | 0 | 1 => (Number.isFinite(n) ? (Math.sign(Math.trunc(n)) as -1 | 0 | 1) : 0);
const clampDt = (dt: number): number => (Number.isFinite(dt) ? Math.min(MAX_STEP_DT, Math.max(0, dt)) : 0);

/**
 * Advances a run by `dt` seconds with one lane request. Pure: no clock, no random, no canvas; the only randomness is the
 * seed inside the state (Req 3.1). Hits depend only on the lane and the row, never on pixels or stickers (Req 3.10).
 * An ended run is returned unchanged with no events (Req 3.5).
 */
export function step(state: RunState, input: RunInput, dt: number): StepResult {
  if (state.status === 'ended') return { state, events: [] };
  const events: RunEvent[] = [];
  const lane = clampLane(state.lane + moveOf(input.lane));
  if (lane !== state.lane) events.push({ kind: 'lane', lane });

  const stepDt = clampDt(dt);
  const advance = state.speed * stepDt;
  let invulnerableFor = Math.max(0, state.invulnerableFor - stepDt);
  const distance = state.distance + advance;

  // Move the rows towards the player, then spawn the ones that are due.
  let rows: Row[] = state.rows.map((r) => ({ ...r, z: r.z - advance }));
  let rngState = state.rngState;
  let nextRowAt = state.nextRowAt;
  let rowsSpawned = state.rowsSpawned;
  const elapsed = state.elapsed + stepDt;
  // "Ready... Go": no row spawns in the first READY_S seconds; the first one spawns at the far end as the time is up.
  if (elapsed < READY_S) nextRowAt = Math.max(nextRowAt, distance + 1e-9);
  else if (state.elapsed < READY_S) nextRowAt = Math.min(nextRowAt, distance);
  while (elapsed >= READY_S && distance >= nextRowAt) {
    const spawned = spawnRow(rngState, state.level, rowsSpawned, ROAD_DEPTH - (distance - nextRowAt));
    rows.push(spawned.row);
    rngState = spawned.rngState;
    rowsSpawned += 1;
    nextRowAt += ROW_SPACING;
  }

  // Resolve each row that reached the player, once, oldest first. It is then removed, so it can never resolve again.
  let lives = state.lives;
  let score = state.score + (Math.floor(distance * SCORE_PER_UNIT) - Math.floor(state.distance * SCORE_PER_UNIT));
  // A row is judged GRACE_S after it reaches the hero (HIT_Z), in the lane the player is in then: a lane change made as the row arrives still counts.
  const judgeAt = HIT_Z - GRACE_S * state.speed;
  const due = rows.filter((r) => r.z <= judgeAt).sort((a, b) => a.id - b.id);
  rows = rows.filter((r) => r.z > judgeAt);
  for (const row of due) {
    const cell = row.cells[lane + 1];
    if (cell === 'monster') {
      // Inside the window the monster costs nothing: the row is already consumed, so it cannot resolve again.
      if (invulnerableFor > 0) continue;
      lives = Math.max(0, lives - 1);
      invulnerableFor = INVULNERABLE_S;
      events.push({ kind: 'hit', rowId: row.id });
      if (lives === 0) break;
    } else if (cell === 'treasure') {
      score += TREASURE_POINTS;
      events.push({ kind: 'grab', rowId: row.id });
    }
  }
  const ended = lives === 0;
  if (ended) events.push({ kind: 'ended' });
  return {
    state: { ...state, rngState, lane, lives, invulnerableFor, score, speed: speedAt(state.level, distance), elapsed, distance, nextRowAt, rows, rowsSpawned, status: ended ? 'ended' : 'running' },
    events,
  };
}

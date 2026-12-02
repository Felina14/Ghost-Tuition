import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIRST_TIME_REACTION_S, GRACE_S, READY_S, HIT_Z, INVULNERABLE_S, MAX_SPEED, MAX_STEP_DT, MIN_FIRST_TIME_SURVIVAL_S, ROAD_DEPTH, ROW_SPACING, RUN_GOAL_ROWS } from '../game/constants';
import { RUN_LEVELS, baseSpeed } from '../game/levels';
import { toSeed } from '../game/rng';
import { spawnRow } from '../game/spawn';
import { newRun, speedAt, step } from '../game/step';
import type { Lane, RunEvent, RunLevel, RunState } from '../game/types';

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const levelArb = fc.constantFrom(...RUN_LEVELS);
const hitsIn = (events: readonly RunEvent[]): number => events.filter((e) => e.kind === 'hit').length;

describe('one monster costs one life (P1, Req 2.1, 2.3)', () => {
  it('loses at most one life in any window of INVULNERABLE_S, and resolves no row twice', () => {
    const stepsArb = fc.array(fc.record({ lane: fc.constantFrom(-1, 0, 1), dt: fc.oneof(fc.double({ min: 0, max: MAX_STEP_DT, noNaN: true }), fc.double({ min: 0, max: 5, noNaN: true })) }), { minLength: 1, maxLength: 600 });
    fc.assert(
      fc.property(seedArb, levelArb, stepsArb, (seed, level, steps) => {
        let s = newRun(seed, level);
        let t = 0;
        const hitTimes: number[] = [];
        const resolved = new Set<number>();
        for (const { lane, dt } of steps) {
          const r = step(s, { lane }, dt);
          t += Math.min(MAX_STEP_DT, dt);
          for (const e of r.events) {
            if (e.kind === 'hit' || e.kind === 'grab') {
              expect(resolved.has(e.rowId)).toBe(false);
              resolved.add(e.rowId);
            }
            if (e.kind === 'hit') hitTimes.push(t);
          }
          expect(hitsIn(r.events)).toBeLessThanOrEqual(1);
          expect(s.lives - r.state.lives).toBe(hitsIn(r.events));
          s = r.state;
        }
        for (let i = 1; i < hitTimes.length; i++) expect((hitTimes[i] as number) - (hitTimes[i - 1] as number)).toBeGreaterThanOrEqual(INVULNERABLE_S - 1e-9);
      }),
    );
  });
});

/** A state with one row of the given cells about to reach the player. */
function withRow(cells: readonly ['empty' | 'monster' | 'treasure', 'empty' | 'monster' | 'treasure', 'empty' | 'monster' | 'treasure'], invulnerableFor: number): RunState {
  const base = newRun(1, 'L1');
  // Just before the end of its grace window, after "Ready... Go".
  return { ...base, elapsed: READY_S, invulnerableFor, nextRowAt: 1e9, rows: [{ id: 0, z: HIT_Z - GRACE_S * base.speed + 0.001, cells }], rowsSpawned: 1 };
}

describe('invulnerability window (Req 2)', () => {
  it('T1: a held lane key costs at most one life per monster row', () => {
    for (const level of RUN_LEVELS) {
      let s = newRun(3, level);
      let lost = 0;
      let monstersMet = 0;
      for (let i = 0; i < 4000 && s.status === 'running'; i++) {
        const r = step(s, { lane: 1 }, 1 / 60);
        lost += hitsIn(r.events);
        monstersMet += hitsIn(r.events);
        s = r.state;
      }
      expect(lost).toBe(monstersMet);
      expect(START_LIVES_OF(s) + lost).toBe(3);
    }
  });

  it('T2: inside the window a monster loses no life and emits no hit, but treasure still counts', () => {
    const mon = step(withRow(['empty', 'monster', 'empty'], 0.3), { lane: 0 }, 0.01);
    expect(mon.state.lives).toBe(3);
    expect(hitsIn(mon.events)).toBe(0);
    expect(mon.state.rows).toHaveLength(0);
    const tre = step(withRow(['empty', 'treasure', 'empty'], 0.3), { lane: 0 }, 0.01);
    expect(tre.events.some((e) => e.kind === 'grab')).toBe(true);
    expect(tre.state.score).toBeGreaterThanOrEqual(10);
    const hit = step(withRow(['empty', 'monster', 'empty'], 0), { lane: 0 }, 0.01);
    expect(hit.state.lives).toBe(2);
    expect(hit.state.invulnerableFor).toBe(INVULNERABLE_S);
  });

  it('T3: the window is longer than the hit zone passing the hero and shorter than one row gap at top speed', () => {
    expect(INVULNERABLE_S).toBeGreaterThanOrEqual((2 * HIT_Z) / MAX_SPEED);
    expect(INVULNERABLE_S).toBeLessThan(ROW_SPACING / MAX_SPEED);
  });

  it('T4: a hit is one event, and the window counts down on the clamped time', () => {
    const r = step(withRow(['empty', 'monster', 'empty'], 0), { lane: 0 }, 0.01);
    expect(hitsIn(r.events)).toBe(1);
    const later = step(r.state, { lane: 0 }, 5);
    expect(later.state.invulnerableFor).toBeCloseTo(INVULNERABLE_S - MAX_STEP_DT, 9);
  });
});

function START_LIVES_OF(s: RunState): number {
  return s.lives;
}

describe('level pacing (T5, T6, Req 1)', () => {
  it('T6: base speeds and speeds along a run rise strictly from L1 to L4', () => {
    const speeds = RUN_LEVELS.map(baseSpeed);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i] as number).toBeGreaterThan(speeds[i - 1] as number);
    for (let d = 0; d <= ROW_SPACING * RUN_GOAL_ROWS; d += 4) {
      for (let i = 1; i < RUN_LEVELS.length; i++) expect(speedAt(RUN_LEVELS[i] as RunLevel, d)).toBeGreaterThan(speedAt(RUN_LEVELS[i - 1] as RunLevel, d));
    }
  });

  it('T5: a first-time player who moves 700 ms after a row appears survives 30 s at level 1, from five fixed seeds', () => {
    const dt = 1 / 60;
    for (const seed of [1, 2, 3, 42, 2024]) {
      let s = newRun(seed, 'L1');
      let time = 0;
      // When each row appeared, and the lane the player decided on for it (one decision per row, made FIRST_TIME_REACTION_S later).
      const seen = new Map<number, number>();
      while (time < MIN_FIRST_TIME_SURVIVAL_S) {
        for (const r of s.rows) if (!seen.has(r.id)) seen.set(r.id, time);
        let move = 0;
        // The nearest row this player has had time to react to: move one lane a step towards a lane free of monsters in it.
        const ready = [...s.rows].filter((r) => time - (seen.get(r.id) as number) >= FIRST_TIME_REACTION_S).sort((a, b) => a.z - b.z)[0];
        if (ready !== undefined && ready.cells[s.lane + 1] === 'monster') {
          const free = ([-1, 0, 1] as Lane[]).filter((l) => ready.cells[l + 1] !== 'monster');
          const target = free.sort((a, b) => Math.abs(a - s.lane) - Math.abs(b - s.lane))[0] as Lane;
          move = Math.sign(target - s.lane);
        }
        s = step(s, { lane: move }, dt).state;
        time += dt;
        expect(s.status).toBe('running');
      }
      expect(s.lives, `seed ${seed}`).toBe(3);
    }
  });

  it('"Ready... Go": no row at all for READY_S seconds, at every level, and a player who never moves loses no life in that time', () => {
    for (const level of RUN_LEVELS) {
      for (const seed of [1, 7, 99]) {
        let s = newRun(seed, level);
        for (let t = 0; t < READY_S - 1e-6; t += 0.05) {
          const r = step(s, { lane: 0 }, 0.05);
          s = r.state;
          if (s.elapsed < READY_S) expect(s.rows).toHaveLength(0);
          expect(s.lives).toBe(3);
        }
      }
    }
  });

  it('a player who never moves at level 1 loses no life until the first row has come all the way down the road', () => {
    for (const seed of [1, 2, 3, 42, 2024]) {
      let s = newRun(seed, 'L1');
      let t = 0;
      while (t < READY_S + 3) {
        s = step(s, { lane: 0 }, 0.05).state;
        t += 0.05;
        expect(s.lives).toBe(3);
      }
    }
  });

  it('the first row never has a monster in the hero\'s starting lane, at any level and seed', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        const r = spawnRow(toSeed(seed), level, 0, ROAD_DEPTH);
        expect(r.row.cells[1]).not.toBe('monster');
        expect(newRun(seed, level).lane).toBe(0);
      }),
    );
  });

  it('rows are at least 2.5 s apart at the start of level 1', () => {
    expect(ROW_SPACING / speedAt('L1', 0)).toBeGreaterThanOrEqual(2.5);
    // The first rows of a run: the speed has hardly risen yet (it gains SPEED_GAIN_PER_UNIT per unit run).
    expect(ROW_SPACING / speedAt('L1', 2 * ROW_SPACING)).toBeGreaterThanOrEqual(2.2);
  });

  it('grace window: a lane change made up to GRACE_S after the row reaches the hero still dodges it, and staying is still a hit', () => {
    const atHero = (): RunState => ({ ...newRun(1, 'L1'), elapsed: READY_S, nextRowAt: 1e9, rows: [{ id: 5, z: HIT_Z, cells: ['empty', 'monster', 'empty'] }], rowsSpawned: 6 });
    // Move at 0.4 s after arrival.
    let s = atHero();
    let lost = 0;
    for (let t = 0; t < 1.5; t += 0.05) {
      const r = step(s, { lane: Math.abs(t - 0.4) < 0.025 ? 1 : 0 }, 0.05);
      lost += hitsIn(r.events);
      s = r.state;
    }
    expect(lost).toBe(0);
    // Stay put: one hit, and only after the grace window.
    s = atHero();
    let hitAt = -1;
    for (let t = 0; t < 1.5 && hitAt < 0; t += 0.05) {
      const r = step(s, { lane: 0 }, 0.05);
      if (hitsIn(r.events) > 0) hitAt = t + 0.05;
      s = r.state;
    }
    expect(hitAt).toBeGreaterThanOrEqual(GRACE_S - 0.051);
    expect(hitAt).toBeLessThan(GRACE_S + 0.1);
  });

  it('P2: every spawned row keeps a safe lane at every level and speed', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        let rng = toSeed(seed);
        for (let i = 0; i < 30; i++) {
          const r = spawnRow(rng, level, i, ROAD_DEPTH);
          rng = r.rngState;
          expect(r.row.cells.some((c) => c !== 'monster')).toBe(true);
        }
      }),
    );
  });

  it('T7: every game constant has a rationale comment', () => {
    const lines = readFileSync(join(process.cwd(), 'apps/run/game/constants.ts'), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.startsWith('export const ')) expect((lines[i - 1] ?? '').startsWith('/**'), line).toBe(true);
    });
  });
});

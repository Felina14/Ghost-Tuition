import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as c from '../game/constants';

describe('run constants (task 4.1)', () => {
  it('has the documented starting values', () => {
    expect([c.LANES, c.START_LIVES, c.SPEED_L1, c.SPEED_L2, c.SPEED_L3, c.SPEED_L4, c.SPEED_GAIN_PER_UNIT, c.MAX_SPEED]).toEqual([3, 3, 3, 4.5, 6, 9, 0.02, 14]);
    expect([c.INVULNERABLE_S, c.FIRST_TIME_REACTION_S, c.MIN_FIRST_TIME_SURVIVAL_S, c.READY_S, c.GRACE_S]).toEqual([0.5, 0.7, 30, 3, 0.5]);
    expect([c.ROW_SPACING, c.ROAD_DEPTH, c.HIT_Z, c.TREASURE_CHANCE, c.TREASURE_POINTS, c.SCORE_PER_UNIT]).toEqual([8, 12, 0.5, 0.5, 10, 1]);
    expect([c.MAX_STEP_DT, c.DEMO_ROWS, c.RUN_GOAL_ROWS, c.CLEAN_MAX_HITS]).toEqual([0.05, 4, 12, 1]);
  });

  it('keeps the values in their documented ranges and relations', () => {
    expect(c.LANES).toBe(3);
    expect(c.START_LIVES).toBeGreaterThan(0);
    expect(c.SPEED_L1).toBeGreaterThan(0);
    expect([c.SPEED_L1, c.SPEED_L2, c.SPEED_L3, c.SPEED_L4]).toEqual([...[c.SPEED_L1, c.SPEED_L2, c.SPEED_L3, c.SPEED_L4]].sort((a, b) => a - b));
    expect(c.MAX_SPEED).toBeGreaterThan(c.SPEED_L4);
    expect(c.SPEED_GAIN_PER_UNIT).toBeGreaterThan(0);
    expect(c.TREASURE_CHANCE).toBeGreaterThanOrEqual(0);
    expect(c.TREASURE_CHANCE).toBeLessThanOrEqual(1);
    expect(c.HIT_Z).toBeGreaterThan(0);
    expect(c.HIT_Z).toBeLessThan(c.ROAD_DEPTH);
    // A capped step can never jump a whole row spacing, so no row is skipped.
    expect(c.MAX_SPEED * c.MAX_STEP_DT).toBeLessThan(c.ROW_SPACING);
    // The demo and a run fit in the rows a run offers, and at least one hit is allowed to count as clean.
    expect(c.DEMO_ROWS).toBeLessThanOrEqual(c.RUN_GOAL_ROWS);
    expect(c.CLEAN_MAX_HITS).toBeLessThan(c.START_LIVES);
    // A run is meant to last well under a minute at the slowest base, "Ready... Go" included. (It was under 30 s before Felina's review asked
    // for at least 2.5 s between rows at level 1, which alone makes 12 rows last 30 s.)
    expect(c.READY_S + (c.RUN_GOAL_ROWS * c.ROW_SPACING) / c.SPEED_L1).toBeLessThan(60);
    // At least 2.5 s between rows at the start of level 1, and the grace window never reaches the next row.
    expect(c.ROW_SPACING / c.SPEED_L1).toBeGreaterThanOrEqual(2.5);
    expect(c.GRACE_S).toBeLessThan(c.ROW_SPACING / c.MAX_SPEED);
  });

  it('gives every exported constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(join(process.cwd(), 'apps/run/game/constants.ts'), 'utf8').split('\n');
    let count = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(Object.keys(c).length);
    expect(count).toBe(23);
  });
});

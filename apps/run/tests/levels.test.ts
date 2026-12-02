import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SPEED_L1, SPEED_L2, SPEED_L3, SPEED_L4 } from '../game/constants';
import { LEVEL_SETTINGS, RUN_LEVELS, baseSpeed, guideOf, monstersPerRow, runLevelOf } from '../game/levels';
import { toSeed } from '../game/rng';
import { spawnRow } from '../game/spawn';

describe('level settings (task 7.2, Req 5.3)', () => {
  it('has speeds that rise from L1 to L4 and two monsters per row only at L4', () => {
    expect(RUN_LEVELS.map(baseSpeed)).toEqual([SPEED_L1, SPEED_L2, SPEED_L3, SPEED_L4]);
    expect(RUN_LEVELS.map(monstersPerRow)).toEqual([1, 1, 1, 2]);
  });

  it('gives a glowing arrow at L1, a faint arrow at L2, and none from L3', () => {
    expect(RUN_LEVELS.map(guideOf)).toEqual(['glowing', 'faint', 'none', 'none']);
  });

  it('spawns exactly as many monsters as the level says, and always leaves a safe lane', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), fc.constantFrom(...RUN_LEVELS), (seed, level) => {
        let s = toSeed(seed);
        for (let i = 0; i < 20; i++) {
          const r = spawnRow(s, level, i, 12);
          s = r.rngState;
          expect(r.row.cells.filter((c) => c === 'monster')).toHaveLength(LEVEL_SETTINGS[level].monsters);
          expect(r.row.cells.some((c) => c !== 'monster')).toBe(true);
        }
      }),
    );
  });

  it('maps a support-level name to its level, and anything else to L1', () => {
    for (const l of RUN_LEVELS) expect(runLevelOf(l)).toBe(l);
    fc.assert(fc.property(fc.string(), (s) => { expect(RUN_LEVELS).toContain(runLevelOf(s)); }));
    expect(runLevelOf('')).toBe('L1');
    expect(runLevelOf('faded')).toBe('L1');
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUN_LEVELS, monstersPerRow } from '../game/levels';
import { nextDraw, toSeed } from '../game/rng';
import { limitMonsters, safeLane, spawnRow } from '../game/spawn';
import type { Cell, Row } from '../game/types';

const seedArb = fc.integer({ min: -(2 ** 31), max: 2 ** 32 });
const levelArb = fc.constantFrom(...RUN_LEVELS);
const monsters = (r: Row): number => r.cells.filter((c) => c === 'monster').length;

describe('seeded generator', () => {
  it('is deterministic and always inside [0, 1)', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const s = toSeed(seed);
        const a = nextDraw(s);
        expect(nextDraw(s)).toEqual(a);
        expect(a.value).toBeGreaterThanOrEqual(0);
        expect(a.value).toBeLessThan(1);
        expect(a.state).toBeGreaterThanOrEqual(0);
        expect(a.state).toBeLessThan(2 ** 32);
      }),
    );
  });

  it('turns any number into a 32-bit seed', () => {
    expect(toSeed(NaN)).toBe(0);
    expect(toSeed(Infinity)).toBe(0);
    expect(toSeed(-1)).toBe(4294967295);
    expect(toSeed(2 ** 32 + 5)).toBe(5);
    expect(toSeed(3.9)).toBe(3);
  });

  it('spreads draws over the range (a weak sanity check, not a statistical test)', () => {
    let state = 12345;
    const buckets = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      const d = nextDraw(state);
      state = d.state;
      buckets[Math.floor(d.value * 4)]!++;
    }
    for (const b of buckets) expect(b).toBeGreaterThan(800);
  });
});

describe('spawnRow (R1)', () => {
  it('always leaves at least one safe lane, at every level, over a long chain of spawns', () => {
    fc.assert(
      fc.property(seedArb, levelArb, fc.integer({ min: 1, max: 60 }), (seed, level, n) => {
        let state = toSeed(seed);
        for (let i = 0; i < n; i++) {
          const { row, rngState } = spawnRow(state, level, i, 12);
          state = rngState;
          expect(row.cells.some((c) => c !== 'monster')).toBe(true);
          expect(monsters(row)).toBe(monstersPerRow(level));
          expect(row.id).toBe(i);
        }
      }),
    );
  });

  it('puts a treasure only in a lane without a monster, and at most one per row', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        let state = toSeed(seed);
        for (let i = 0; i < 40; i++) {
          const { row, rngState } = spawnRow(state, level, i, 12);
          state = rngState;
          expect(row.cells.filter((c) => c === 'treasure').length).toBeLessThanOrEqual(1);
          expect(monsters(row) + row.cells.filter((c) => c === 'treasure').length).toBeLessThanOrEqual(3);
        }
      }),
    );
  });

  it('is deterministic: the same state, level and id give the same row and next state', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        expect(spawnRow(toSeed(seed), level, 3, 12)).toEqual(spawnRow(toSeed(seed), level, 3, 12));
      }),
    );
  });

  it('uses the same number of draws whatever the outcome, so the state after a spawn follows only the level', () => {
    fc.assert(
      fc.property(seedArb, seedArb, levelArb, (a, b, level) => {
        const draws = (seed: number): number => {
          const target = spawnRow(toSeed(seed), level, 0, 12).rngState;
          let s = toSeed(seed);
          for (let i = 1; i <= 10; i++) {
            s = nextDraw(s).state;
            if (s === target) return i;
          }
          return -1;
        };
        expect(draws(a)).toBe(draws(b));
        expect(draws(a)).toBeGreaterThan(0);
      }),
    );
  });

  it('places two monsters in distinct lanes at L4 and one at L1 to L3', () => {
    for (const level of RUN_LEVELS) {
      let state = 99;
      for (let i = 0; i < 200; i++) {
        const { row, rngState } = spawnRow(state, level, i, 12);
        state = rngState;
        expect(monsters(row)).toBe(level === 'L4' ? 2 : 1);
      }
    }
  });

  it('can put a monster in every lane over many rows (the lanes are all used)', () => {
    const seen = new Set<number>();
    let state = 7;
    for (let i = 0; i < 100; i++) {
      const { row, rngState } = spawnRow(state, 'L1', i, 12);
      state = rngState;
      row.cells.forEach((c, k) => c === 'monster' && seen.add(k));
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });
});

describe('limitMonsters guard (exhaustive over all 27 rows)', () => {
  it('turns exactly the all-monster row into two monsters, and changes nothing else', () => {
    const cells: Cell[] = ['empty', 'monster', 'treasure'];
    for (const a of cells) for (const b of cells) for (const c of cells) {
      const out = limitMonsters([a, b, c]);
      expect(out.some((x) => x !== 'monster'), `${a} ${b} ${c}`).toBe(true);
      if (a === 'monster' && b === 'monster' && c === 'monster') expect(out).toEqual(['monster', 'monster', 'empty']);
      else expect(out).toEqual([a, b, c]);
    }
  });
});

describe('safeLane (R13)', () => {
  it('names a lane that holds no monster, in -1..1, for every row (exhaustive for rows with a safe lane)', () => {
    const cells: Cell[] = ['empty', 'monster', 'treasure'];
    for (const a of cells) for (const b of cells) for (const c of cells) {
      if (a === 'monster' && b === 'monster' && c === 'monster') continue;
      const row: Row = { id: 0, z: 1, cells: [a, b, c] };
      const lane = safeLane(row);
      expect([-1, 0, 1]).toContain(lane);
      expect(row.cells[lane + 1]).not.toBe('monster');
      // It is the leftmost such lane.
      for (let k = 0; k < lane + 1; k++) expect(row.cells[k]).toBe('monster');
    }
  });

  it('names a safe lane for every spawned row', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        let state = toSeed(seed);
        for (let i = 0; i < 30; i++) {
          const { row, rngState } = spawnRow(state, level, i, 12);
          state = rngState;
          expect(row.cells[safeLane(row) + 1]).not.toBe('monster');
        }
      }),
    );
  });
});

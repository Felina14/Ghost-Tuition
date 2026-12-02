import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { rowsPassed } from '../game/attempt';
import { DEMO_ROWS, MAX_STEP_DT, START_LIVES } from '../game/constants';
import { botInput, demoDone, demoSeed, demoStep, newDemo } from '../game/demo';
import { RUN_LEVELS } from '../game/levels';
import { safeLane } from '../game/spawn';
import { newRun } from '../game/step';
import type { RunState } from '../game/types';

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });

/** Plays the whole demo, returning every state. */
function playDemo(seed: number, level: Parameters<typeof newDemo>[1], dt = MAX_STEP_DT): RunState[] {
  const states = [newDemo(seed, level)];
  for (let i = 0; i < 5000 && !demoDone(states[states.length - 1] as RunState); i++) states.push(demoStep(states[states.length - 1] as RunState, dt).state);
  return states;
}

const deepFreeze = <T>(o: T): T => {
  if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

describe("Bones's demo (task 7.4, R14, Req 5.5)", () => {
  it('is a separate run with its own seed, so it never shows the rows the player will get', () => {
    fc.assert(
      fc.property(seedArb, fc.constantFrom(...RUN_LEVELS), (seed, level) => {
        expect(demoSeed(seed)).not.toBe(seed);
        const demo = newDemo(seed, level);
        expect(demo.seed).toBe(demoSeed(seed));
        expect(demo.seed).not.toBe(newRun(seed, level).seed);
      }),
    );
  });

  it('R14: running a demo leaves the player\'s run exactly as a fresh run (the demo cannot touch it)', () => {
    fc.assert(
      fc.property(seedArb, fc.constantFrom(...RUN_LEVELS), (seed, level) => {
        const player = deepFreeze(newRun(seed, level));
        const before = JSON.stringify(player);
        playDemo(seed, level);
        expect(JSON.stringify(player)).toBe(before);
        expect(newRun(seed, level)).toEqual(player);
        expect(player.lives).toBe(START_LIVES);
        expect(player.score).toBe(0);
      }),
    );
  });

  it('shows the safe way: Bones never loses a life, at any level, and runs exactly the demo rows', () => {
    fc.assert(
      fc.property(seedArb, fc.constantFrom(...RUN_LEVELS), (seed, level) => {
        const states = playDemo(seed, level);
        const last = states[states.length - 1] as RunState;
        for (const s of states) expect(s.lives).toBe(START_LIVES);
        expect(last.status).toBe('running');
        expect(rowsPassed(last)).toBeGreaterThanOrEqual(DEMO_ROWS);
        expect(rowsPassed(states[states.length - 2] as RunState)).toBeLessThan(DEMO_ROWS);
      }),
    );
  });

  it('is the same every time for the same seed and level', () => {
    fc.assert(fc.property(seedArb, fc.constantFrom(...RUN_LEVELS), (seed, level) => { expect(playDemo(seed, level)).toEqual(playDemo(seed, level)); }));
  });

  it('moves one lane towards the safe lane of the next row, and stays when it is already there or no row is coming', () => {
    const s = newDemo(1, 'L1');
    expect(botInput(s)).toEqual({ lane: 0 });
    const withRow = (lane: -1 | 0 | 1, cells: RunState['rows'][number]['cells']): RunState => ({ ...s, lane, rows: [{ id: 0, z: 5, cells }] });
    const row = ['monster', 'monster', 'empty'] as const;
    expect(safeLane({ id: 0, z: 5, cells: row })).toBe(1);
    expect(botInput(withRow(-1, row))).toEqual({ lane: 1 });
    expect(botInput(withRow(1, row))).toEqual({ lane: 0 });
    expect(botInput(withRow(1, ['empty', 'monster', 'monster']))).toEqual({ lane: -1 });
  });

  it('reaches the demo end for any frame length, including long frames', () => {
    for (const dt of [0.001, 0.016, 0.05, 1]) {
      const last = playDemo(3, 'L4', dt).at(-1) as RunState;
      expect(demoDone(last)).toBe(true);
      expect(last.lives).toBe(START_LIVES);
    }
  });
});

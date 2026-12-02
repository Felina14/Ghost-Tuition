import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HIT_Z, MAX_SPEED, MAX_STEP_DT, ROAD_DEPTH, ROW_SPACING, START_LIVES } from '../game/constants';
import { RUN_LEVELS, baseSpeed } from '../game/levels';
import { newRun, speedAt, step } from '../game/step';
import { safeLane } from '../game/spawn';
import type { RunEvent, RunInput, RunLevel, RunState } from '../game/types';

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const levelArb = fc.constantFrom(...RUN_LEVELS);
const laneInput = fc.oneof(fc.constantFrom(-1, 0, 1), fc.integer({ min: -1000, max: 1000 }), fc.constantFrom(NaN, Infinity, -Infinity));
const dtArb = fc.oneof(fc.double({ min: 0, max: MAX_STEP_DT, noNaN: true }), fc.double({ min: -5, max: 5, noNaN: true }), fc.constantFrom(NaN, Infinity));
const stepArb = fc.record({ lane: laneInput }).chain((input) => dtArb.map((dt) => ({ input: input as RunInput, dt })));
const runArb = fc.record({ seed: seedArb, level: levelArb, steps: fc.array(stepArb, { minLength: 1, maxLength: 400 }) });

/** Plays a whole run and returns every state and event, for the properties below. */
function play(seed: number, level: RunLevel, steps: readonly { input: RunInput; dt: number }[]): { states: RunState[]; events: RunEvent[][] } {
  let s = newRun(seed, level);
  const states = [s];
  const events: RunEvent[][] = [];
  for (const { input, dt } of steps) {
    const r = step(s, input, dt);
    s = r.state;
    states.push(s);
    events.push([...r.events]);
  }
  return { states, events };
}
/** A long run that never moves, so monsters in the centre lane do reach the player and the run can end. */
const staying = (n: number): { input: RunInput; dt: number }[] => Array.from({ length: n }, () => ({ input: { lane: 0 }, dt: MAX_STEP_DT }));

describe('newRun', () => {
  it('starts in the centre with full lives, no score and no rows', () => {
    for (const level of RUN_LEVELS) {
      const s = newRun(5, level);
      expect(s).toMatchObject({ lane: 0, lives: START_LIVES, score: 0, distance: 0, rows: [], rowsSpawned: 0, status: 'running', speed: baseSpeed(level) });
    }
  });
});

describe('step: lane (R2)', () => {
  it('keeps the lane within -1..1 for any input, including huge and non-finite requests', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        for (const s of play(seed, level, steps).states) expect([-1, 0, 1]).toContain(s.lane);
      }),
    );
  });

  it('moves one lane per step in the direction of the request, and stops at the edges', () => {
    let s = newRun(1, 'L1');
    s = step(s, { lane: 1 }, 0).state;
    expect(s.lane).toBe(1);
    s = step(s, { lane: 1 }, 0).state;
    expect(s.lane).toBe(1);
    s = step(s, { lane: -50 }, 0).state;
    expect(s.lane).toBe(0);
    s = step(s, { lane: -1 }, 0).state;
    s = step(s, { lane: -1 }, 0).state;
    expect(s.lane).toBe(-1);
    expect(step(s, { lane: NaN }, 0).state.lane).toBe(-1);
  });

  it('reports a lane event only when the lane changed', () => {
    const s = newRun(1, 'L1');
    expect(step(s, { lane: 1 }, 0).events).toEqual([{ kind: 'lane', lane: 1 }]);
    expect(step(s, { lane: 0 }, 0).events).toEqual([]);
    expect(step(step(s, { lane: 1 }, 0).state, { lane: 1 }, 0).events).toEqual([]);
  });
});

describe('step: lives and the end (R3)', () => {
  it('never lets lives go below 0, and ends the run in exactly the step where lives reach 0', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        const { states, events } = play(seed, level, steps);
        states.forEach((s, i) => {
          expect(s.lives).toBeGreaterThanOrEqual(0);
          expect(s.lives).toBeLessThanOrEqual(START_LIVES);
          expect(s.status === 'ended').toBe(s.lives === 0);
          if (i === 0) return;
          const before = states[i - 1] as RunState;
          const ev = events[i - 1] as RunEvent[];
          // Ended exactly when lives reach 0: an `ended` event comes in the step where it flips, and never otherwise.
          expect(ev.filter((e) => e.kind === 'ended')).toHaveLength(before.status === 'running' && s.status === 'ended' ? 1 : 0);
          // An ended run stays exactly as it was and says nothing.
          if (before.status === 'ended') {
            expect(s).toBe(before);
            expect(ev).toEqual([]);
          }
        });
      }),
    );
  });

  it('does end long runs, one life per hit, and the ended event is the last event of its step', () => {
    for (const level of RUN_LEVELS) {
      const { states, events } = play(3, level, staying(3000));
      const last = states[states.length - 1] as RunState;
      expect(last.status).toBe('ended');
      expect(last.lives).toBe(0);
      const flat = events.flat();
      expect(flat.filter((e) => e.kind === 'hit')).toHaveLength(START_LIVES);
      expect(flat.filter((e) => e.kind === 'ended')).toHaveLength(1);
      const stepWithEnd = events.find((e) => e.some((x) => x.kind === 'ended')) as RunEvent[];
      expect(stepWithEnd[stepWithEnd.length - 1]).toEqual({ kind: 'ended' });
    }
  });

  it('ignores all input after the end', () => {
    const { states } = play(3, 'L4', staying(3000));
    const ended = states[states.length - 1] as RunState;
    fc.assert(
      fc.property(laneInput, dtArb, (lane, dt) => {
        const r = step(ended, { lane }, dt);
        expect(r.state).toBe(ended);
        expect(r.events).toEqual([]);
      }),
    );
  });
});

describe('step: score (R4)', () => {
  it('never decreases, and rises only by whole numbers', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        const { states } = play(seed, level, steps);
        for (let i = 1; i < states.length; i++) {
          expect((states[i] as RunState).score).toBeGreaterThanOrEqual((states[i - 1] as RunState).score);
          expect(Number.isInteger((states[i] as RunState).score)).toBe(true);
        }
      }),
    );
  });

  it('grows with distance even without treasure', () => {
    const s = play(1, 'L1', staying(10)).states.at(-1) as RunState;
    expect(s.score).toBe(Math.floor(s.distance));
  });
});

describe('step: determinism (R5)', () => {
  it('gives the same run for the same seed and inputs, state for state and event for event', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        const a = play(seed, level, steps);
        const b = play(seed, level, steps);
        expect(b).toEqual(a);
      }),
    );
  });

  it('does not mutate the state it is given', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        let s = newRun(seed, level);
        for (const { input, dt } of steps) {
          const frozen = JSON.stringify(s);
          const r = step(s, input, dt);
          expect(JSON.stringify(s)).toBe(frozen);
          s = r.state;
        }
      }),
    );
  });

  it('gives different rows for different seeds (not all seeds collapse to one run)', () => {
    const rowsOf = (seed: number): string => JSON.stringify(play(seed, 'L1', staying(120)).states.at(-1)?.rows);
    expect(new Set([1, 2, 3, 4, 5, 6].map(rowsOf)).size).toBeGreaterThan(1);
  });
});

describe('step: rows are resolved once (R6)', () => {
  it('emits at most one hit or grab per row id over the whole run, and never more than the rows that crossed the player', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        const { states, events } = play(seed, level, steps);
        const ids = events.flat().flatMap((e) => (e.kind === 'hit' || e.kind === 'grab' ? [e.rowId] : []));
        expect(new Set(ids).size).toBe(ids.length);
        const last = states[states.length - 1] as RunState;
        expect(ids.length).toBeLessThanOrEqual(last.rowsSpawned - last.rows.length);
        // Rows still on the road have not reached the player yet, and no resolved row is still on the road.
        for (const r of last.rows) {
          expect(r.z).toBeGreaterThan(HIT_Z);
          expect(ids).not.toContain(r.id);
        }
      }),
    );
  });

  it('charges a monster hit once and pays a treasure once, in the player lane only', () => {
    // Walk a run, and check every hit and grab against the row's cell in the lane at that step.
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        let s = newRun(seed, level);
        for (const { input, dt } of steps) {
          const before = s;
          const r = step(s, input, dt);
          s = r.state;
          for (const e of r.events) {
            if (e.kind !== 'hit' && e.kind !== 'grab') continue;
            // The row is no longer in the new state, so read it from a replay of the same step's spawn: rows spawn with their id.
            const known = [...before.rows].find((x) => x.id === e.rowId);
            if (known) expect(known.cells[s.lane + 1]).toBe(e.kind === 'hit' ? 'monster' : 'treasure');
          }
          if (r.state.status === 'ended') break;
        }
      }),
    );
  });

  it('spaces rows ROW_SPACING apart and spawns them at the far end of the road', () => {
    const { states } = play(2, 'L1', staying(200));
    for (const st of states) {
      const sorted = [...st.rows].sort((a, b) => a.id - b.id);
      for (let i = 1; i < sorted.length; i++) expect((sorted[i - 1] as { z: number }).z - (sorted[i] as { z: number }).z).toBeCloseTo(-ROW_SPACING, 6);
      for (const r of st.rows) expect(r.z).toBeLessThanOrEqual(ROAD_DEPTH + 1e-9);
    }
  });

  it('clamps dt: a huge or negative dt moves no more than MAX_STEP_DT would', () => {
    const a = step(newRun(1, 'L1'), { lane: 0 }, 1000).state;
    const b = step(newRun(1, 'L1'), { lane: 0 }, MAX_STEP_DT).state;
    expect(a).toEqual(b);
    expect(step(newRun(1, 'L1'), { lane: 0 }, -3).state.distance).toBe(0);
  });
});

describe('step: speed (R7)', () => {
  it('never falls, and never exceeds MAX_SPEED', () => {
    fc.assert(
      fc.property(runArb, ({ seed, level, steps }) => {
        const { states } = play(seed, level, steps);
        for (let i = 0; i < states.length; i++) {
          const s = states[i] as RunState;
          expect(s.speed).toBeLessThanOrEqual(MAX_SPEED);
          expect(s.speed).toBeGreaterThanOrEqual(baseSpeed(level));
          if (i > 0) expect(s.speed).toBeGreaterThanOrEqual((states[i - 1] as RunState).speed);
        }
      }),
    );
  });

  it('is non-decreasing in distance for every level, and capped', () => {
    fc.assert(
      fc.property(levelArb, fc.double({ min: 0, max: 5000, noNaN: true }), fc.double({ min: 0, max: 5000, noNaN: true }), (level, a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(speedAt(level, hi)).toBeGreaterThanOrEqual(speedAt(level, lo));
        expect(speedAt(level, hi)).toBeLessThanOrEqual(MAX_SPEED);
      }),
    );
    expect(speedAt('L1', 0)).toBe(3.5);
    expect(speedAt('L4', 0)).toBe(9);
    expect(speedAt('L1', 1e6)).toBe(MAX_SPEED);
  });
});

describe('step: following the safe lane (R13 in play)', () => {
  it('never loses a life when the player moves to the safe lane of the nearest row', () => {
    fc.assert(
      fc.property(seedArb, levelArb, (seed, level) => {
        let s = newRun(seed, level);
        for (let i = 0; i < 1500 && s.status === 'running'; i++) {
          const nearest = [...s.rows].sort((a, b) => a.z - b.z)[0];
          const want = nearest ? safeLane(nearest) : 0;
          // Walk towards the safe lane: one lane per step is quick enough because rows are 8 units apart.
          s = step(s, { lane: Math.sign(want - s.lane) }, MAX_STEP_DT).state;
        }
        expect(s.status).toBe('running');
        expect(s.lives).toBe(START_LIVES);
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, InterpreterInput, Item } from '../../../skeleton/index';
import { EVENT_TYPES, commitOf, initialState, interpreter } from '../checker';
import type { RunInterpState } from '../checker';
import { attemptSeed, hitsOf, outcomeOf, readTarget, rowsPassed } from '../game/attempt';
import { readCommitted, writeCommitted } from '../game/committed';
import { CLEAN_MAX_HITS, MAX_STEP_DT, RUN_GOAL_ROWS, START_LIVES } from '../game/constants';
import { RUN_LEVELS } from '../game/levels';
import { nextRowOfState, safeLane } from '../game/spawn';
import { newRun, step } from '../game/step';
import { noticeFor, onAppEvent } from '../rules';

const ctx = (supportLevel: string, target: Record<string, number> = { seed: 7, rows: RUN_GOAL_ROWS }): InterpreterInput => ({ kind: 'context', t: 0, itemId: 'run-1', target, supportLevel, reason: 'start' });
const tick = (dt = MAX_STEP_DT): InterpreterInput => ({ kind: 'tick', t: 0, dt });
const key = (k: string, repeat = false): InterpreterInput => ({ kind: 'key', t: 0, key: k, ...(repeat ? { repeat: true as const } : {}) });

/** Feeds inputs and collects every event, as the host does (without its guards). */
function feed(start: RunInterpState, inputs: readonly InterpreterInput[]): { state: RunInterpState; events: AppEvent[] } {
  let state = start;
  const events: AppEvent[] = [];
  for (const i of inputs) {
    const r = interpreter.step(state, i);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}
const ticks = (n: number): InterpreterInput[] => Array.from({ length: n }, () => tick());
const item = (target: Record<string, number> = { seed: 7, rows: RUN_GOAL_ROWS }): Item => ({ id: 'run-1', label: 'Run 1', pass: { consecutiveCorrect: 1 }, target });

/** Plays a whole attempt with the player always moving to the safe lane of the nearest row. */
function playSafely(start: RunInterpState, max = 6000): { state: RunInterpState; events: AppEvent[] } {
  let state = start;
  const events: AppEvent[] = [];
  for (let i = 0; i < max && state.outcome === null; i++) {
    const row = nextRowOfState(state.run);
    const want = row ? safeLane(row) : 0;
    const k = want < state.run.lane ? 'ArrowLeft' : want > state.run.lane ? 'ArrowRight' : null;
    const r = k ? feed(state, [key(k), tick()]) : feed(state, [tick()]);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

describe('Interpreter (task 7.3, Req 5.1, 5.4)', () => {
  it('declares its two event types, and starts with a fresh, unfinished run', () => {
    expect(interpreter.eventTypes).toEqual(['run_clean', 'run_failed']);
    expect(EVENT_TYPES).toEqual(['run_clean', 'run_failed']);
    const s = interpreter.initial();
    expect(s.outcome).toBeNull();
    expect(s.started).toBe(false);
    expect(interpreter.inProgress(s)).toBe(false);
  });

  it('takes its level, seed and goal from the context input', () => {
    for (const level of RUN_LEVELS) {
      const s = feed(initialState(), [ctx(level, { seed: 99, rows: 5 })]).state;
      expect(s.level).toBe(level);
      expect(s.goal).toBe(5);
      expect(s.run.level).toBe(level);
      expect(s.run.seed).toBe(attemptSeed(99, 0));
    }
    expect(feed(initialState(), [ctx('faded')]).state.level).toBe('L1');
  });

  it('moves the run only on a tick, and a key only chooses the next lane move', () => {
    let s = feed(initialState(), [ctx('L1')]).state;
    s = feed(s, [key('ArrowRight')]).state;
    expect(s.run.lane).toBe(0);
    expect(s.run.distance).toBe(0);
    s = feed(s, [tick()]).state;
    expect(s.run.lane).toBe(1);
    expect(s.run.distance).toBeGreaterThan(0);
    expect(s.started).toBe(true);
    expect(interpreter.inProgress(s)).toBe(true);
  });

  it('takes the arrow keys and A and D, one lane per press, and ignores a held key and every other input kind', () => {
    const base = feed(initialState(), [ctx('L1')]).state;
    const lane = (inputs: InterpreterInput[]): number => feed(base, [...inputs, tick()]).state.run.lane;
    expect(lane([key('ArrowLeft')])).toBe(-1);
    expect(lane([key('a')])).toBe(-1);
    expect(lane([key('ArrowRight')])).toBe(1);
    expect(lane([key('d')])).toBe(1);
    expect(lane([key('ArrowLeft', true)])).toBe(0);
    expect(lane([key('x'), key('ArrowUp'), { kind: 'key-up', t: 0, key: 'ArrowLeft' }])).toBe(0);
    expect(lane([{ kind: 'attempt-end', t: 0 }, { kind: 'stroke', t: 0, stroke: { source: 'touch', points: [] } }])).toBe(0);
    // Two presses before one tick still move one lane.
    expect(lane([key('ArrowRight'), key('ArrowRight')])).toBe(1);
  });

  it('ignores a tick that is not a number', () => {
    const s = feed(initialState(), [ctx('L1')]).state;
    expect(interpreter.step(s, { kind: 'tick', t: 0, dt: NaN }).state).toBe(s);
  });

  it('is deterministic: the same inputs give the same states and events', () => {
    const arb = fc.array(fc.oneof(fc.constantFrom('ArrowLeft', 'ArrowRight', 'a', 'd').map((k) => key(k)), fc.double({ min: 0, max: 0.08, noNaN: true }).map((dt) => tick(dt))), { maxLength: 300 });
    fc.assert(
      fc.property(fc.constantFrom(...RUN_LEVELS), fc.integer({ min: 0, max: 1000 }), arb, (level, seed, inputs) => {
        const run = () => feed(feed(initialState(), [ctx(level, { seed, rows: 6 })]).state, inputs);
        expect(run()).toEqual(run());
      }),
    );
  });

  it('never emits an event twice, and goes quiet after the run is over (R3 through the Interpreter)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...RUN_LEVELS), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 1, max: 30 }), (level, seed, rows) => {
        const { state, events } = feed(feed(initialState(), [ctx(level, { seed, rows })]).state, ticks(5000));
        expect(state.outcome).not.toBeNull();
        expect(events).toHaveLength(1);
        expect(EVENT_TYPES).toContain(events[0]?.type);
        // Once over, more ticks and keys change nothing.
        const more = feed(state, [key('ArrowLeft'), tick(), tick()]);
        expect(more.state).toBe(state);
        expect(more.events).toEqual([]);
      }),
    );
  });

  it('a player who stays put loses all lives, and the event says why', () => {
    const { state, events } = feed(feed(initialState(), [ctx('L1', { seed: 3, rows: 40 })]).state, ticks(6000));
    expect(state.run.lives).toBe(0);
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('run_failed');
    expect(events[0]?.payload['reason']).toBe('lives');
    expect(events[0]?.payload['hits']).toBe(START_LIVES);
  });

  it('a player who always takes the safe lane reaches the goal with no hits, a clean run, at every level', () => {
    fc.assert(
      fc.property(fc.constantFrom(...RUN_LEVELS), fc.integer({ min: 0, max: 5000 }), (level, seed) => {
        const { state, events } = playSafely(feed(initialState(), [ctx(level, { seed, rows: RUN_GOAL_ROWS })]).state);
        expect(events).toHaveLength(1);
        expect(events[0]?.type).toBe('run_clean');
        expect(events[0]?.payload['hits']).toBe(0);
        expect(rowsPassed(state.run)).toBeGreaterThanOrEqual(RUN_GOAL_ROWS);
        expect(state.run.status).toBe('running');
      }),
    );
  });

  it('a retry (resetGesture) gives a new attempt with new rows, the same level and goal, and nothing carried over', () => {
    const played = feed(feed(initialState(), [ctx('L2', { seed: 5, rows: 8 })]).state, ticks(40)).state;
    const again = interpreter.resetGesture(played);
    expect(again.attempt).toBe(1);
    expect(again.level).toBe('L2');
    expect(again.goal).toBe(8);
    expect(again.started).toBe(false);
    expect(again.outcome).toBeNull();
    expect(again.run).toEqual(newRun(attemptSeed(5, 1), 'L2'));
    expect(attemptSeed(5, 1)).not.toBe(attemptSeed(5, 0));
    expect(interpreter.inProgress(again)).toBe(false);
  });

  it('commits plain JSON that reads back to exactly what was committed', () => {
    fc.assert(
      fc.property(fc.constantFrom(...RUN_LEVELS), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 400 }), (level, seed, n) => {
        const s = feed(feed(initialState(), [ctx(level, { seed, rows: 10 })]).state, ticks(n)).state;
        const json = JSON.parse(JSON.stringify(interpreter.committed(s))) as unknown;
        expect(readCommitted(json)).toEqual(commitOf(s));
        expect(writeCommitted(commitOf(s))).toEqual(json);
      }),
    );
  });

  it('reads nothing from a commit that is not valid, instead of throwing', () => {
    for (const bad of [null, 7, 'x', [], {}, { run: null }, { run: { attempt: 1 } }, { run: { attempt: 1, goal: 5, started: true, outcome: { kind: 'bogus' }, state: {}, events: [] } }]) expect(readCommitted(bad)).toBeNull();
    const good = JSON.parse(JSON.stringify(interpreter.committed(initialState()))) as { run: { state: { rows: unknown[]; level: string } } };
    good.run.state.level = 'L9';
    expect(readCommitted(good)).toBeNull();
  });
});

describe('outcome and target helpers', () => {
  it('reads a target with defaults for anything missing or invalid', () => {
    expect(readTarget({ seed: 4, rows: 9 })).toEqual({ seed: 4, rows: 9 });
    expect(readTarget(undefined)).toEqual({ seed: 1, rows: RUN_GOAL_ROWS });
    expect(readTarget({ seed: 'x', rows: 0 })).toEqual({ seed: 1, rows: RUN_GOAL_ROWS });
    expect(readTarget({ rows: 1000 })).toEqual({ seed: 1, rows: RUN_GOAL_ROWS });
    expect(readTarget([1, 2])).toEqual({ seed: 1, rows: RUN_GOAL_ROWS });
    fc.assert(fc.property(fc.anything(), (t) => { const r = readTarget(t); expect(r.rows).toBeGreaterThanOrEqual(1); expect(Number.isInteger(r.seed)).toBe(true); }));
  });

  it('gives each attempt its own seed, always the same one for the same attempt', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), fc.integer({ min: 0, max: 50 }), (base, n) => {
        expect(attemptSeed(base, n)).toBe(attemptSeed(base, n));
        expect(attemptSeed(base, n)).toBeGreaterThanOrEqual(0);
        expect(attemptSeed(base, n)).toBeLessThan(2 ** 32);
        expect(attemptSeed(base, n + 1)).not.toBe(attemptSeed(base, n));
      }),
    );
  });

  it('calls a run clean at the goal with at most CLEAN_MAX_HITS hits, failed with more, failed with no lives, and not over before the goal', () => {
    const run = (lives: number, passed: number, status: 'running' | 'ended' = 'running') => ({ ...newRun(1, 'L1'), lives, rowsSpawned: passed, rows: [], status });
    expect(outcomeOf(run(START_LIVES, 5), 12)).toBeNull();
    expect(outcomeOf(run(START_LIVES, 12), 12)).toEqual({ kind: 'clean' });
    expect(outcomeOf(run(START_LIVES - CLEAN_MAX_HITS, 12), 12)).toEqual({ kind: 'clean' });
    expect(outcomeOf(run(START_LIVES - CLEAN_MAX_HITS - 1, 12), 12)).toEqual({ kind: 'failed', reason: 'hits' });
    expect(outcomeOf(run(0, 3, 'ended'), 12)).toEqual({ kind: 'failed', reason: 'lives' });
    expect(hitsOf(run(1, 0))).toBe(2);
  });
});

describe('rules: from events to results (Req 5.4)', () => {
  const ev = (type: string, payload: Record<string, unknown>): AppEvent => ({ type, payload: payload as AppEvent['payload'] });

  it('a clean run is correct; a failed run is a mistake with a code, a hint and the numbers; both are deterministic', () => {
    expect(onAppEvent(ev('run_clean', { hits: 0 }), item())).toEqual({ status: 'correct' });
    const lives = onAppEvent(ev('run_failed', { hits: 3, reason: 'lives' }), item());
    expect(lives).toMatchObject({ status: 'mistake', mistake: { code: 'run-no-lives', bodyPart: 'lane', actual: '3 hits, no lives left' } });
    const hits = onAppEvent(ev('run_failed', { hits: 2, reason: 'hits' }), item());
    expect(hits).toMatchObject({ status: 'mistake', mistake: { code: 'run-too-many-hits', expected: 'at most 1 hit', actual: '2 hits' } });
    expect(onAppEvent(ev('run_failed', { hits: 2, reason: 'hits' }), item())).toEqual(hits);
    for (const r of [lives, hits]) if (r.status === 'mistake') expect(r.mistake.hint.length).toBeGreaterThan(10);
  });

  it('an event it cannot read is uncertain, never a mistake', () => {
    expect(onAppEvent(ev('run_failed', {}), item()).status).toBe('uncertain');
    expect(onAppEvent(ev('run_failed', { hits: 2 }), item()).status).toBe('uncertain');
    expect(onAppEvent(ev('run_failed', { hits: 'x', reason: 'lives' }), item()).status).toBe('uncertain');
    expect(onAppEvent(ev('something_else', { hits: 0 }), item()).status).toBe('uncertain');
    fc.assert(fc.property(fc.string(), fc.anything(), (type, v) => { expect(['correct', 'uncertain', 'mistake']).toContain(onAppEvent(ev(type, { hits: v as never }), null).status); }));
  });

  it('words a finished run from its numbers alone', () => {
    expect(noticeFor(ev('run_clean', { hits: 0, score: 120 }), null)).toBe('Clean run! 0 hits and a score of 120.');
    expect(noticeFor(ev('run_clean', { hits: 1, score: 90 }), null)).toBe('Clean run! 1 hit and a score of 90.');
    expect(noticeFor(ev('run_failed', { hits: 3, score: 40, reason: 'lives' }), null)).toBe('Your score was 40.');
    expect(noticeFor(ev('run_failed', { hits: 3 }), null)).toBeNull();
    expect(noticeFor(ev('other', { hits: 3, score: 1 }), null)).toBeNull();
  });
});

describe('the run through the Interpreter equals the plain game rules', () => {
  it('moves exactly like `step` for the same seed, lane requests and ticks', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), fc.array(fc.tuple(fc.constantFrom(-1, 0, 1), fc.double({ min: 0, max: 0.05, noNaN: true })), { maxLength: 200 }), (seed, plan) => {
        let s = feed(initialState(), [ctx('L1', { seed, rows: 99 })]).state;
        let plain = newRun(attemptSeed(seed, 0), 'L1');
        for (const [move, dt] of plan) {
          if (s.outcome !== null) break;
          const k = move === -1 ? 'ArrowLeft' : move === 1 ? 'ArrowRight' : null;
          s = feed(s, k ? [key(k), tick(dt)] : [tick(dt)]).state;
          plain = step(plain, { lane: move }, dt).state;
          expect(s.run).toEqual(plain);
        }
      }),
    );
  });
});

import { describe, expect, it } from 'vitest';
import type { Stroke } from '../../../skeleton/index';
import { EMPTY_ATTEMPT, reduceAttempt, type AttemptAction, type AttemptState } from './attempt';

const stroke = (n: number): Stroke => ({ source: n % 2 === 0 ? 'touch' : 'air', points: [{ x: n, y: n, t: n }] });
const run = (actions: AttemptAction[], start: AttemptState = EMPTY_ATTEMPT) => {
  let state = start;
  const attempts: (readonly Stroke[] | null)[] = [];
  for (const a of actions) {
    const r = reduceAttempt(state, a);
    state = r.state;
    attempts.push(r.attempt);
  }
  return { state, attempts };
};

describe('attempt buffer', () => {
  it('collects strokes in the order they ended', () => {
    const { state } = run([1, 2, 3].map((n) => ({ type: 'add', stroke: stroke(n) })));
    expect(state.strokes.map((s) => s.points[0]!.t)).toEqual([1, 2, 3]);
  });

  it('undoLast removes only the most recent stroke and delivers nothing', () => {
    const { state, attempts } = run([{ type: 'add', stroke: stroke(1) }, { type: 'add', stroke: stroke(2) }, { type: 'undoLast' }]);
    expect(state.strokes.map((s) => s.points[0]!.t)).toEqual([1]);
    expect(attempts.every((a) => a === null)).toBe(true);
  });

  it('undoLast and clear on an empty buffer change nothing (same state object)', () => {
    expect(reduceAttempt(EMPTY_ATTEMPT, { type: 'undoLast' }).state).toBe(EMPTY_ATTEMPT);
    expect(reduceAttempt(EMPTY_ATTEMPT, { type: 'clear' }).state).toBe(EMPTY_ATTEMPT);
  });

  it('clear empties the buffer and delivers nothing', () => {
    const { state, attempts } = run([{ type: 'add', stroke: stroke(1) }, { type: 'clear' }]);
    expect(state.strokes).toEqual([]);
    expect(attempts).toEqual([null, null]);
  });

  it('done returns the whole attempt in order and empties the buffer', () => {
    const { state, attempts } = run([{ type: 'add', stroke: stroke(1) }, { type: 'add', stroke: stroke(2) }, { type: 'done' }]);
    expect(attempts[2]?.map((s) => s.points[0]!.t)).toEqual([1, 2]);
    expect(state.strokes).toEqual([]);
  });

  it('done on an empty buffer returns an empty attempt, not null', () => {
    expect(reduceAttempt(EMPTY_ATTEMPT, { type: 'done' }).attempt).toEqual([]);
  });

  it('a second done after done returns an empty attempt: no stroke is delivered twice', () => {
    const { attempts } = run([{ type: 'add', stroke: stroke(1) }, { type: 'done' }, { type: 'done' }]);
    expect(attempts[1]).toHaveLength(1);
    expect(attempts[2]).toEqual([]);
  });

  it('never changes the state it was given', () => {
    const s0: AttemptState = { strokes: [stroke(1), stroke(2)] };
    const copy = JSON.parse(JSON.stringify(s0));
    for (const a of [{ type: 'add', stroke: stroke(3) }, { type: 'undoLast' }, { type: 'clear' }, { type: 'done' }] as AttemptAction[]) reduceAttempt(s0, a);
    expect(s0).toEqual(copy);
  });
});

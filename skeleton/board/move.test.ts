import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_MOVE_MS } from '../constants';
import { counterPositions } from './layout';
import { createMovePlayer, interpolate, type MoveScheduler, type MoveSink } from './move';
import type { BoardColumn, BoardState, CounterPos } from './types';

const col = (upper: 0 | 1, lower: 0 | 1 | 2 | 3 | 4): BoardColumn => ({ upper, lower, value: upper * 5 + lower, label: 'c' });
const state = (...cols: Array<[0 | 1, 0 | 1 | 2 | 3 | 4]>): BoardState => ({ columns: cols.map(([u, l]) => col(u, l)), inUse: cols.length, selected: null, highlight: null });
const arbCol = fc.tuple(fc.constantFrom(0 as const, 1 as const), fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const));
const arbState = fc.integer({ min: 1, max: 5 }).chain((n) => fc.tuple(...Array.from({ length: n }, () => arbCol)).map((cols) => state(...cols)));
const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

describe('interpolate (Req 7.1, 13.6)', () => {
  it('starts at the first state and ends at the second', () => {
    fc.assert(
      fc.property(arbState, (a) => {
        const b = state(...a.columns.map((c): [0 | 1, 0 | 1 | 2 | 3 | 4] => [c.upper === 1 ? 0 : 1, c.lower === 4 ? 0 : ((c.lower + 1) as 1 | 2 | 3 | 4)]));
        const start = interpolate(a, b, 0);
        const end = interpolate(a, b, 1);
        counterPositions(a.columns).forEach((p, i) => expect([close(start[i]!.y, p.y), close(start[i]!.x, p.x)]).toEqual([true, true]));
        counterPositions(b.columns).forEach((p, i) => expect([close(end[i]!.y, p.y), close(end[i]!.x, p.x)]).toEqual([true, true]));
      }),
    );
  });

  it('is monotone and bounded: each counter only moves from where it was to where it goes, and never past either', () => {
    fc.assert(
      fc.property(arbState, fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 2, maxLength: 12 }), (a, ps) => {
        const b = state(...a.columns.map((c): [0 | 1, 0 | 1 | 2 | 3 | 4] => [c.upper === 1 ? 0 : 1, c.lower === 0 ? 4 : 0]));
        const from = counterPositions(a.columns);
        const to = counterPositions(b.columns);
        const sorted = [...ps].sort((x, y) => x - y);
        let prev: CounterPos[] | null = null;
        for (const p of sorted) {
          const frame = interpolate(a, b, p);
          frame.forEach((f, i) => {
            const lo = Math.min(from[i]!.y, to[i]!.y) - 1e-9;
            const hi = Math.max(from[i]!.y, to[i]!.y) + 1e-9;
            expect(f.y).toBeGreaterThanOrEqual(lo);
            expect(f.y).toBeLessThanOrEqual(hi);
            if (prev) {
              const dir = Math.sign(to[i]!.y - from[i]!.y);
              expect((f.y - prev[i]!.y) * dir).toBeGreaterThanOrEqual(-1e-9);
            }
          });
          prev = frame;
        }
      }),
    );
  });

  it('is clamped outside 0..1, treats a non-number as the end, and jumps when the boards differ in size', () => {
    const a = state([0, 0]);
    const b = state([1, 2]);
    const end = counterPositions(b.columns);
    for (const p of [-5, 7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const f = interpolate(a, b, p);
      f.forEach((x, i) => expect(x.y >= Math.min(counterPositions(a.columns)[i]!.y, end[i]!.y) - 1e-9 && x.y <= Math.max(counterPositions(a.columns)[i]!.y, end[i]!.y) + 1e-9).toBe(true));
    }
    expect(interpolate(a, b, Number.NaN).map((p) => p.y)).toEqual(end.map((p) => p.y));
    const wider = state([0, 0], [0, 0]);
    expect(interpolate(a, wider, 0.5).map((p) => [p.x, p.y])).toEqual(counterPositions(wider.columns).map((p) => [p.x, p.y]));
  });

  it('keeps the columns where they are: only y changes between two states of the same size', () => {
    fc.assert(fc.property(arbState, (a) => interpolate(a, a, 0.37).every((p, i) => close(p.x, counterPositions(a.columns)[i]!.x))));
  });
});

/** A fake scheduler: time moves only when the test says so, and callbacks run when it does. */
function fake() {
  let t = 0;
  let next = 1;
  const pending = new Map<number, () => void>();
  const scheduler: MoveScheduler = { now: () => t, request: (cb) => (pending.set(next, cb), next++), cancel: (h) => void pending.delete(h) };
  const drawn: Array<readonly CounterPos[] | null> = [];
  const captions: string[] = [];
  const sink: MoveSink = { drawFrames: (f) => void drawn.push(f), setCaption: (c) => void captions.push(c) };
  const tick = (ms: number): void => {
    t += ms;
    const run = [...pending.entries()];
    pending.clear();
    for (const [, cb] of run) cb();
  };
  return { scheduler, sink, drawn, captions, tick, pending: () => pending.size };
}

describe('createMovePlayer (Req 7.1, 7.2, 13.6)', () => {
  const a = state([0, 0]);
  const b = state([1, 3]);

  it('shows the caption, slides the counters over BOARD_MOVE_MS and ends once', () => {
    const f = fake();
    const done: number[] = [];
    const player = createMovePlayer({ sink: f.sink, scheduler: f.scheduler, reducedMotion: () => false });
    player.play(a, b, 'Push the top counter down', () => void done.push(1));
    expect(f.captions).toEqual(['Push the top counter down']);
    expect(done).toEqual([]);
    for (let i = 0; i < 20; i++) f.tick(BOARD_MOVE_MS / 10);
    expect(done).toEqual([1]);
    expect(f.pending()).toBe(0);
    const ys = f.drawn.filter((x): x is readonly CounterPos[] => x !== null).map((fr) => fr[0]!.y);
    // The first counter slides from the away place to the set place, monotonically, and ends exactly there.
    expect(ys.length).toBeGreaterThan(5);
    for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThanOrEqual(ys[i - 1]! - 1e-9);
    expect(close(ys[ys.length - 1]!, counterPositions(b.columns)[0]!.y)).toBe(true);
  });

  it('under Reduced_Motion jumps to the end at once, shows the caption, and asks for no frames', () => {
    const f = fake();
    let done = 0;
    createMovePlayer({ sink: f.sink, scheduler: f.scheduler, reducedMotion: () => true }).play(a, b, 'Now it is set', () => void done++);
    expect(f.captions).toEqual(['Now it is set']);
    expect(f.drawn).toHaveLength(1);
    expect(close((f.drawn[0] as readonly CounterPos[])[0]!.y, counterPositions(b.columns)[0]!.y)).toBe(true);
    expect(f.pending()).toBe(0);
    expect(done).toBe(1);
  });

  it('can be cancelled: no end call, the pending frame is dropped, and the counters go back to their own places', () => {
    const f = fake();
    let done = 0;
    const player = createMovePlayer({ sink: f.sink, scheduler: f.scheduler, reducedMotion: () => false });
    player.play(a, b, 'x', () => void done++);
    f.tick(100);
    player.cancel();
    expect(f.pending()).toBe(0);
    expect(f.drawn[f.drawn.length - 1]).toBeNull();
    f.tick(BOARD_MOVE_MS * 2);
    expect(done).toBe(0);
  });

  it('starting a new move stops the old one first', () => {
    const f = fake();
    const player = createMovePlayer({ sink: f.sink, scheduler: f.scheduler, reducedMotion: () => false });
    let first = 0;
    player.play(a, b, 'one', () => void first++);
    f.tick(50);
    player.play(b, a, 'two');
    expect(f.pending()).toBe(1);
    for (let i = 0; i < 20; i++) f.tick(BOARD_MOVE_MS / 10);
    expect(first).toBe(0);
    expect(f.captions).toEqual(['one', 'two']);
  });

  it('is generic: it takes two boards and a caption and knows no Item or step list', () => {
    expect(createMovePlayer.length).toBe(1);
    const f = fake();
    const player = createMovePlayer({ sink: f.sink, scheduler: f.scheduler, reducedMotion: () => true });
    expect(Object.keys(player).sort()).toEqual(['cancel', 'play']);
  });
});

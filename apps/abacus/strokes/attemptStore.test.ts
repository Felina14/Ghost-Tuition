import { describe, expect, it } from 'vitest';
import type { Stroke } from '../../../skeleton/index';
import { createAttemptStore } from './attemptStore';

const stroke = (n: number): Stroke => ({ source: 'air', points: [{ x: n, y: n, t: n }] });

describe('attempt store', () => {
  it('holds strokes in order, notifies on every change and not on a no-op', () => {
    const s = createAttemptStore();
    let calls = 0;
    const off = s.subscribe(() => void calls++);
    s.undoLast();
    s.clear();
    expect(calls).toBe(0); // nothing to undo or clear
    s.add(stroke(1));
    s.add(stroke(2));
    expect(calls).toBe(2);
    s.undoLast();
    expect(s.state().strokes.map((x) => x.points[0]!.t)).toEqual([1]);
    off();
    s.add(stroke(3));
    expect(calls).toBe(3); // the unsubscribed listener hears nothing more
  });

  it('done returns the attempt and empties the buffer; a second done returns an empty attempt', () => {
    const s = createAttemptStore();
    s.add(stroke(1));
    s.add(stroke(2));
    expect(s.done().map((x) => x.points[0]!.t)).toEqual([1, 2]);
    expect(s.state().strokes).toEqual([]);
    expect(s.done()).toEqual([]);
  });
});

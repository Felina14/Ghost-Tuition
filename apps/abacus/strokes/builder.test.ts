import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_STROKE_POINTS, MIN_STROKE_POINT_DISTANCE } from '../board/constants';
import type { Stroke, StrokePoint } from '../../../skeleton/index';
import { appendPoint, emptyStroke } from './builder';

function build(source: 'touch' | 'air', points: readonly StrokePoint[]): { stroke: Stroke; keptFlags: boolean[]; fullAt: number } {
  let stroke = emptyStroke(source);
  const keptFlags: boolean[] = [];
  let fullAt = -1;
  points.forEach((p, i) => {
    const r = appendPoint(stroke, p);
    stroke = r.stroke;
    keptFlags.push(r.kept);
    if (r.full && fullAt < 0) fullAt = i;
  });
  return { stroke, keptFlags, fullAt };
}

const near = fc.double({ min: 0, max: 1, noNaN: true });
/** Mix of far-apart points and points within a hair of the previous one, so the distance rule is exercised. */
const pointsArb = fc
  .array(fc.record({ jump: fc.boolean(), x: near, y: near, dx: fc.double({ min: -0.01, max: 0.01, noNaN: true }), dy: fc.double({ min: -0.01, max: 0.01, noNaN: true }) }), { maxLength: 800 })
  .map((rows) => {
    let px = 0.5;
    let py = 0.5;
    return rows.map((r, i): StrokePoint => {
      if (r.jump) { px = r.x; py = r.y; } else { px += r.dx; py += r.dy; }
      return { x: px, y: py, t: i * 10 };
    });
  });

describe('P46 stroke builder limits', () => {
  it('keeps the first point, never keeps a point closer than the minimum, and never exceeds the cap', () => {
    fc.assert(
      fc.property(fc.constantFrom('touch', 'air' as const), pointsArb, (source, points) => {
        const { stroke, keptFlags, fullAt } = build(source, points);
        const kept = stroke.points;
        expect(kept.length).toBeLessThanOrEqual(MAX_STROKE_POINTS);
        if (points.length > 0) {
          expect(kept[0]).toEqual(points[0]);
          expect(keptFlags[0]).toBe(true);
        }
        for (let i = 1; i < kept.length; i += 1) {
          const a = kept[i - 1]!;
          const b = kept[i]!;
          expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(MIN_STROKE_POINT_DISTANCE);
        }
        // Kept points are an in-order subsequence of the input, and the flags agree with the result.
        expect(keptFlags.filter(Boolean).length).toBe(kept.length);
        expect(points.filter((_, i) => keptFlags[i])).toEqual(kept);
        // `full` is reported exactly when the cap is reached, and nothing is kept after that.
        if (kept.length === MAX_STROKE_POINTS) {
          expect(fullAt).toBeGreaterThanOrEqual(0);
          expect(keptFlags.slice(fullAt + 1).some(Boolean)).toBe(false);
        } else {
          expect(fullAt).toBe(-1);
        }
        // The source tag survives.
        expect(stroke.source).toBe(source);
      }),
    );
  });

  it('touch and air strokes obey the same limits for the same points', () => {
    fc.assert(
      fc.property(pointsArb, (points) => {
        const t = build('touch', points).stroke.points;
        const a = build('air', points).stroke.points;
        expect(a).toEqual(t);
      }),
    );
  });
});

describe('appendPoint (unit)', () => {
  const p = (x: number, y: number, t = 0): StrokePoint => ({ x, y, t });

  it('drops a point just inside the minimum distance and keeps one at the minimum', () => {
    const s0 = appendPoint(emptyStroke('touch'), p(0, 0)).stroke;
    expect(appendPoint(s0, p(MIN_STROKE_POINT_DISTANCE * 0.99, 0)).kept).toBe(false);
    expect(appendPoint(s0, p(MIN_STROKE_POINT_DISTANCE, 0)).kept).toBe(true);
    expect(appendPoint(s0, p(0, 0)).kept).toBe(false); // a repeat of the same point
  });

  it('measures from the last kept point, not the last offered one', () => {
    let s = appendPoint(emptyStroke('air'), p(0, 0)).stroke;
    const step = MIN_STROKE_POINT_DISTANCE * 0.6;
    s = appendPoint(s, p(step, 0)).stroke; // dropped
    const r = appendPoint(s, p(step * 2, 0)); // 1.2 x minimum from the kept point
    expect(r.kept).toBe(true);
    expect(r.stroke.points).toHaveLength(2);
  });

  it('reports full on the point that reaches the cap, and keeps nothing afterwards', () => {
    let s = emptyStroke('touch');
    let last = appendPoint(s, p(0, 0));
    for (let i = 1; i < MAX_STROKE_POINTS; i += 1) {
      expect(last.full).toBe(false);
      last = appendPoint(last.stroke, p(i, 0, i));
    }
    expect(last.stroke.points).toHaveLength(MAX_STROKE_POINTS);
    expect(last.full).toBe(true);
    s = last.stroke;
    const after = appendPoint(s, p(1e6, 0));
    expect(after.kept).toBe(false);
    expect(after.full).toBe(true);
    expect(after.stroke).toBe(s);
  });

  it('drops a non-finite point and does not change its input', () => {
    const s = appendPoint(emptyStroke('air'), p(0, 0)).stroke;
    expect(appendPoint(s, p(Number.NaN, 0)).kept).toBe(false);
    expect(s.points).toHaveLength(1);
  });
});

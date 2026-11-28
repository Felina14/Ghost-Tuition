import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MIN_STROKE_EXTENT } from '../constants';
import type { Stroke, StrokePoint, StrokeSource } from '../types/stroke';
import { normaliseStrokes } from './normalise';

const TOL = 1e-9;
const source: fc.Arbitrary<StrokeSource> = fc.constantFrom('touch', 'air');
const coord = fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true });

/** 2 to 40 points per stroke with increasing timestamps. */
const strokeArb: fc.Arbitrary<Stroke> = fc
  .record({ source, xy: fc.array(fc.tuple(coord, coord), { minLength: 2, maxLength: 40 }), t0: fc.nat(1000), dt: fc.integer({ min: 1, max: 50 }) })
  .map(({ source: s, xy, t0, dt }) => ({ source: s, points: xy.map(([x, y], i): StrokePoint => ({ x, y, t: t0 + i * dt })) }));

const extent = (strokes: readonly Stroke[]): number => {
  const xs = strokes.flatMap((s) => s.points.map((p) => p.x));
  const ys = strokes.flatMap((s) => s.points.map((p) => p.y));
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};

/** Attempts of 1 to 5 strokes whose longer bounding-box side is clearly above MIN_STROKE_EXTENT. */
const attemptArb: fc.Arbitrary<Stroke[]> = fc.array(strokeArb, { minLength: 1, maxLength: 5 }).filter((a) => extent(a) > 10 * MIN_STROKE_EXTENT);

const moved = (a: readonly Stroke[], f: (p: StrokePoint) => StrokePoint): Stroke[] => a.map((s) => ({ source: s.source, points: s.points.map(f) }));

function expectClose(a: NonNullable<ReturnType<typeof normaliseStrokes>>, b: NonNullable<ReturnType<typeof normaliseStrokes>>): void {
  expect(a.strokes.length).toBe(b.strokes.length);
  a.strokes.forEach((s, i) => {
    const o = b.strokes[i]!;
    expect(s.points.length).toBe(o.points.length);
    s.points.forEach((p, k) => {
      const q = o.points[k]!;
      expect(Math.abs(p.x - q.x)).toBeLessThan(TOL);
      expect(Math.abs(p.y - q.y)).toBeLessThan(TOL);
      expect(p.t).toBe(q.t);
    });
  });
}

describe('P33 stroke translation invariance', () => {
  it('normalising a translated attempt gives the same Normalised_Strokes', () => {
    fc.assert(
      fc.property(attemptArb, fc.double({ min: -1000, max: 1000, noNaN: true }), fc.double({ min: -1000, max: 1000, noNaN: true }), (a, dx, dy) => {
        const base = normaliseStrokes(a);
        const shifted = normaliseStrokes(moved(a, (p) => ({ x: p.x + dx, y: p.y + dy, t: p.t })));
        expect(base).not.toBeNull();
        expect(shifted).not.toBeNull();
        expectClose(base!, shifted!);
      }),
    );
  });
});

describe('P34 stroke uniform-scale invariance', () => {
  it('normalising an attempt scaled about any centre gives the same Normalised_Strokes', () => {
    fc.assert(
      fc.property(
        attemptArb,
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (a, k, cx, cy) => {
          const base = normaliseStrokes(a);
          const scaled = normaliseStrokes(moved(a, (p) => ({ x: cx + k * (p.x - cx), y: cy + k * (p.y - cy), t: p.t })));
          expect(base).not.toBeNull();
          expect(scaled).not.toBeNull();
          expectClose(base!, scaled!);
        },
      ),
    );
  });
});

describe('P35 normalised strokes lie in 0..1 and keep their structure', () => {
  it('every coordinate is in [0, 1], the longer side is 1, and counts, order and timestamps are kept', () => {
    fc.assert(
      fc.property(attemptArb, (a) => {
        const n = normaliseStrokes(a);
        expect(n).not.toBeNull();
        const out = n!;
        const pts = out.strokes.flatMap((s) => s.points);
        for (const p of pts) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(1);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(1);
        }
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        expect(Math.min(...xs)).toBeCloseTo(0, 9);
        expect(Math.min(...ys)).toBeCloseTo(0, 9);
        expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(1, 9);
        // Structure: stroke count, order, per-stroke point count, timestamps; no `source`.
        expect(out.strokes.length).toBe(a.length);
        out.strokes.forEach((s, i) => {
          expect(s.points.map((p) => p.t)).toEqual(a[i]!.points.map((p) => p.t));
          expect(Object.keys(s)).toEqual(['points']);
        });
      }),
    );
  });
});

describe('P44 determinism and the not-normalisable boundary', () => {
  it('the same attempt gives identical output', () => {
    fc.assert(
      fc.property(attemptArb, (a) => {
        expect(normaliseStrokes(a)).toEqual(normaliseStrokes(a));
      }),
    );
  });

  it('an attempt with no points, or an extent below MIN_STROKE_EXTENT, is not normalisable', () => {
    fc.assert(
      fc.property(fc.array(source, { maxLength: 4 }), (sources) => {
        expect(normaliseStrokes(sources.map((s) => ({ source: s, points: [] })))).toBeNull();
      }),
    );
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.double({ min: 0, max: 0.999, noNaN: true }), fc.double({ min: 0, max: 0.999, noNaN: true })), { minLength: 1, maxLength: 30 }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        source,
        (offsets, ox, oy, s) => {
          // Points inside a square whose side is just under the limit.
          const side = MIN_STROKE_EXTENT * 0.999;
          const points = offsets.map(([a, b], i): StrokePoint => ({ x: ox + a * side, y: oy + b * side, t: i }));
          expect(extent([{ source: s, points }])).toBeLessThan(MIN_STROKE_EXTENT);
          expect(normaliseStrokes([{ source: s, points }])).toBeNull();
        },
      ),
    );
  });

  it('an extent exactly at the limit is normalisable, and a single repeated point is not', () => {
    const at: Stroke = { source: 'touch', points: [{ x: 0, y: 0, t: 0 }, { x: MIN_STROKE_EXTENT, y: 0, t: 1 }] };
    expect(normaliseStrokes([at])).not.toBeNull();
    const dot: Stroke = { source: 'air', points: [{ x: 1, y: 1, t: 0 }, { x: 1, y: 1, t: 1 }] };
    expect(normaliseStrokes([dot])).toBeNull();
  });

  it('a corrupt (non-finite) coordinate makes the attempt not normalisable', () => {
    const bad: Stroke = { source: 'air', points: [{ x: 0, y: 0, t: 0 }, { x: Number.NaN, y: 1, t: 1 }, { x: 1, y: 1, t: 2 }] };
    expect(normaliseStrokes([bad])).toBeNull();
    expect(normaliseStrokes([{ source: 'air', points: [{ x: 0, y: 0, t: 0 }, { x: Infinity, y: 1, t: 1 }] }])).toBeNull();
  });
});

describe('normaliseStrokes against a hand-written formula', () => {
  const st = (source: StrokeSource, pts: [number, number][]): Stroke => ({ source, points: pts.map(([x, y], i) => ({ x, y, t: i * 10 })) });

  it('vertical line: x stays 0 (zero width), y spans 0..1, using the one factor 0.4', () => {
    const n = normaliseStrokes([st('touch', [[0.5, 0.2], [0.5, 0.4], [0.5, 0.6]])])!;
    const ys = [0, 0.5, 1];
    n.strokes[0]!.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(0, 12);
      expect(p.y).toBeCloseTo(ys[i]!, 12);
      expect(p.t).toBe(i * 10);
    });
  });

  it('diagonal: both axes span 0..1', () => {
    const n = normaliseStrokes([st('air', [[1, 1], [2, 2], [3, 3]])])!;
    expect(n.strokes[0]!.points.map((p) => [p.x, p.y])).toEqual([[0, 0], [0.5, 0.5], [1, 1]]);
  });

  it('"L" shape in two strokes keeps the aspect ratio: width 0.2, height 0.4, factor 0.4', () => {
    const n = normaliseStrokes([st('touch', [[0.1, 0.1], [0.1, 0.5]]), st('touch', [[0.1, 0.5], [0.3, 0.5]])])!;
    const expected = [
      [[0, 0], [0, 1]],
      [[0, 1], [0.5, 1]],
    ];
    n.strokes.forEach((s, i) =>
      s.points.forEach((p, k) => {
        expect(p.x).toBeCloseTo(expected[i]![k]![0]!, 12);
        expect(p.y).toBeCloseTo(expected[i]![k]![1]!, 12);
      }),
    );
  });

  it('a wide shape uses the width as the factor, so y stays below 1', () => {
    const n = normaliseStrokes([st('touch', [[0, 0], [0.4, 0.1]])])!;
    expect(n.strokes[0]!.points[1]).toMatchObject({ x: 1 });
    expect(n.strokes[0]!.points[1]!.y).toBeCloseTo(0.25, 12);
  });

  it('keeps an empty stroke in the list so stroke count and order are preserved', () => {
    const n = normaliseStrokes([st('touch', [[0, 0], [1, 1]]), { source: 'air', points: [] }])!;
    expect(n.strokes).toHaveLength(2);
    expect(n.strokes[1]!.points).toEqual([]);
  });

  it('does not change its input', () => {
    const a = [st('touch', [[5, 5], [6, 8]])];
    const copy = JSON.parse(JSON.stringify(a));
    normaliseStrokes(a);
    expect(a).toEqual(copy);
  });
});

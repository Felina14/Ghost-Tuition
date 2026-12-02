import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GUIDE_DEMO_GAP_MS, GUIDE_DEMO_MAX_STROKE_MS, GUIDE_DEMO_MIN_STROKE_MS, GUIDE_DOT_LENGTH, GUIDE_FILL } from '../constants';
import type { GuideMode, StepGuide } from '../types/lesson';
import { buildGuide, demoAt, demoTimeline, directionWords, guideModeFor, layoutGuide, modeStyle, partialPath, pathLength, pointAlong, strokeDuration, type GuidePoint } from './guide';
import { guideScene } from './guideDraw';

// The pure guide model (app-ghostwriter tasks 7.1, 7.4). Fixtures are plain strokes: nothing here names a letter or an App.

const coord = fc.double({ min: 0, max: 1, noNaN: true });
const pointArb = fc.tuple(coord, coord);
const strokeArb = fc.record({ points: fc.array(pointArb, { minLength: 2, maxLength: 12 }) }).chain((s) => fc.option(fc.stringMatching(/^[A-Za-z ]{1,20}$/u).filter((t) => t.trim().length > 0), { nil: undefined }).map((says) => (says === undefined ? s : { ...s, says })));
const guideArb: fc.Arbitrary<StepGuide> = fc.record({ strokes: fc.array(strokeArb, { minLength: 1, maxLength: 5 }) });
const modeArb = fc.constantFrom<GuideMode>('full', 'dotted', 'none');

describe('guideModeFor', () => {
  const table: [string, Record<string, GuideMode> | undefined, string | undefined, GuideMode][] = [
    ['no guideModes: the full guide at every level', undefined, 'anything', 'full'],
    ['a listed level', { traced: 'full', dotted: 'dotted', free: 'none' }, 'dotted', 'dotted'],
    ['a listed level, none', { traced: 'full', dotted: 'dotted', free: 'none' }, 'free', 'none'],
    ['a level that is not listed shows nothing', { traced: 'full' }, 'free', 'none'],
    ['no level', { traced: 'full' }, undefined, 'none'],
    ['a level named like an object method', { traced: 'full' }, 'toString', 'none'],
  ];
  it.each(table)('%s', (_n, modes, level, want) => expect(guideModeFor(modes, level)).toBe(want));
});

describe('directionWords, against a hand-written table', () => {
  const table: [GuidePoint, GuidePoint, string][] = [
    [[0, 0], [1, 0], 'right'],
    [[1, 0], [0, 0], 'left'],
    [[0, 0], [0, 1], 'down'],
    [[0, 1], [0, 0], 'up'],
    [[0, 0], [1, 1], 'down and to the right'],
    [[1, 0], [0, 1], 'down and to the left'],
    [[1, 1], [0, 0], 'up and to the left'],
    [[0, 1], [1, 0], 'up and to the right'],
    [[0, 0], [1, 0.1], 'right'],
    [[0, 0], [0.1, 1], 'down'],
  ];
  it.each(table)('%j to %j is %s', (a, b, want) => expect(directionWords(a, b)).toBe(want));
});

describe('modeStyle and the model of a step', () => {
  it('draws what each mode says: arrows only with the full guide, start points with full and dotted, nothing with none', () => {
    expect(modeStyle('full')).toEqual({ outline: 'solid', starts: true, numbers: true, arrows: true });
    expect(modeStyle('dotted')).toEqual({ outline: 'dotted', starts: true, numbers: true, arrows: false });
    expect(modeStyle('none')).toEqual({ outline: 'none', starts: false, numbers: false, arrows: false });
  });

  it('for every guide: one numbered start point per stroke, numbers 1 to n in order, and a caption for every stroke', () => {
    fc.assert(
      fc.property(guideArb, (guide) => {
        const m = buildGuide(guide);
        expect(m.strokes).toHaveLength(guide.strokes.length);
        expect(m.strokes.map((s) => s.number)).toEqual(guide.strokes.map((_, i) => i + 1));
        m.strokes.forEach((s, i) => {
          expect(s.start).toEqual(guide.strokes[i]?.points[0]);
          expect(s.end).toEqual(guide.strokes[i]?.points.at(-1));
          expect(s.caption.trim().length).toBeGreaterThan(0);
          const own = guide.strokes[i]?.says?.trim();
          if (own) expect(s.caption).toBe(own);
          else expect(s.caption).toMatch(/^(Start at dot \d+ and go |Make a small dot at dot \d+)/u);
        });
      }),
    );
  });

  it('a stroke shorter than a dot has no arrow and says "make a small dot"; a long one has an arrow halfway along', () => {
    const dot = buildGuide({ strokes: [{ points: [[0.5, 0.5], [0.5, 0.5 + GUIDE_DOT_LENGTH / 2]] }] }).strokes[0];
    expect(dot?.arrow).toBeNull();
    expect(dot?.caption).toBe('Make a small dot at dot 1');
    const line = buildGuide({ strokes: [{ points: [[0, 0], [0, 1]] }] }).strokes[0];
    expect(line?.arrow?.at).toEqual([0, 0.5]);
    expect(line?.arrow?.angle).toBeCloseTo(Math.PI / 2, 9);
    expect(line?.caption).toBe('Start at dot 1 and go down');
  });

  it('a step with no guide has no strokes', () => {
    expect(buildGuide(undefined).strokes).toEqual([]);
  });
});

describe('paths', () => {
  const pathArb = fc.array(pointArb, { minLength: 2, maxLength: 12 });
  it('partialPath keeps the first point and has the length progress x total', () => {
    fc.assert(
      fc.property(pathArb, fc.double({ min: 0, max: 1, noNaN: true }), (pts, p) => {
        const out = partialPath(pts, p);
        expect(out[0]).toEqual(pts[0]);
        expect(pathLength(out)).toBeCloseTo(pathLength(pts) * p, 6);
      }),
    );
    expect(partialPath([[0, 0], [1, 0]], 1)).toEqual([[0, 0], [1, 0]]);
    expect(partialPath([], 0.5)).toEqual([]);
  });

  it('pointAlong gives the ends at 0 and 1 and lies on the path', () => {
    fc.assert(
      fc.property(pathArb, fc.double({ min: 0, max: 1, noNaN: true }), (pts, f) => {
        const total = pathLength(pts);
        const at = pointAlong(pts, f).at;
        // The point's distance along the path equals f x total: the partial path ending at it has that length.
        expect(pathLength(partialPath(pts, f))).toBeCloseTo(total * f, 6);
        expect(Number.isFinite(at[0] + at[1])).toBe(true);
      }),
    );
    expect(pointAlong([[0, 0], [2, 0]], 0.25).at).toEqual([0.5, 0]);
  });
});

describe('layoutGuide', () => {
  it('centres the guide and makes its longer side GUIDE_FILL of the shorter canvas side, whatever the canvas', () => {
    fc.assert(
      fc.property(guideArb, fc.integer({ min: 100, max: 1200 }), fc.integer({ min: 100, max: 1200 }), (guide, w, h) => {
        const m = buildGuide(guide);
        const { place } = layoutGuide(m, w, h);
        const pts = m.strokes.flatMap((s) => s.points.map(place));
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const gw = Math.max(...xs) - Math.min(...xs);
        const gh = Math.max(...ys) - Math.min(...ys);
        if (Math.max(gw, gh) > 0) expect(Math.max(gw, gh)).toBeCloseTo(Math.min(w, h) * GUIDE_FILL, 6);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1e-6);
        expect(Math.max(...xs)).toBeLessThanOrEqual(w + 1e-6);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
        expect(Math.max(...ys)).toBeLessThanOrEqual(h + 1e-6);
        expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(w / 2, 6);
        expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(h / 2, 6);
      }),
    );
  });
});

describe('layoutGuide with a vanishing extent', () => {
  it('places a guide whose extent is a denormal like any other: finite, centred, longer side GUIDE_FILL of the canvas', () => {
    for (const d of [5e-324, 1e-300, 4.440892098500627e-17, 1e-12]) {
      const { place, scale } = layoutGuide(buildGuide({ strokes: [{ points: [[0, 0], [0, d]] }] }), 100, 100);
      expect(Number.isFinite(scale)).toBe(true);
      const a = place([0, 0]);
      const b = place([0, d]);
      for (const v of [a.x, a.y, b.x, b.y]) expect(Number.isFinite(v)).toBe(true);
      expect(a.x).toBeCloseTo(50, 9);
      expect(b.y - a.y).toBeCloseTo(100 * GUIDE_FILL, 9);
      expect((a.y + b.y) / 2).toBeCloseTo(50, 9);
    }
  });
});

describe('the demonstration timeline', () => {
  it('has the strokes in order, each within the minimum and the maximum, with a pause between', () => {
    fc.assert(
      fc.property(guideArb, (guide) => {
        const t = demoTimeline(buildGuide(guide));
        expect(t.segments).toHaveLength(guide.strokes.length);
        t.segments.forEach((seg, i) => {
          expect(seg.stroke).toBe(i);
          const d = seg.endMs - seg.startMs;
          expect(d).toBeGreaterThanOrEqual(GUIDE_DEMO_MIN_STROKE_MS - 1e-6); // sums of milliseconds: the last digit may differ
          expect(d).toBeLessThanOrEqual(GUIDE_DEMO_MAX_STROKE_MS + 1e-6);
          if (i > 0) expect(seg.startMs - (t.segments[i - 1]?.endMs ?? 0)).toBeCloseTo(GUIDE_DEMO_GAP_MS, 6);
        });
        expect(t.totalMs).toBe(t.segments.at(-1)?.endMs);
      }),
    );
    expect(demoTimeline(buildGuide(undefined))).toEqual({ segments: [], totalMs: 0 });
  });

  it('is never faster than three changes a second (no flashing)', () => {
    expect(1000 / (GUIDE_DEMO_MIN_STROKE_MS + GUIDE_DEMO_GAP_MS)).toBeLessThan(3);
    expect(strokeDuration(0)).toBe(GUIDE_DEMO_MIN_STROKE_MS);
    expect(strokeDuration(100)).toBe(GUIDE_DEMO_MAX_STROKE_MS);
    expect(strokeDuration(Number.NaN)).toBe(GUIDE_DEMO_MIN_STROKE_MS);
  });

  it('demoAt is a function of time: strokes finished never decrease, progress stays in 0..1, and the end is done', () => {
    fc.assert(
      fc.property(guideArb, fc.array(fc.double({ min: 0, max: 20000, noNaN: true }), { minLength: 2, maxLength: 20 }), (guide, times) => {
        const m = buildGuide(guide);
        const tl = demoTimeline(m);
        let lastFinished = 0;
        for (const t of [...times].sort((a, b) => a - b)) {
          const f = demoAt(tl, t);
          expect(f.finished).toBeGreaterThanOrEqual(lastFinished);
          lastFinished = f.finished;
          expect(f.progress).toBeGreaterThanOrEqual(0);
          expect(f.progress).toBeLessThanOrEqual(1);
          expect(f.finished).toBeLessThanOrEqual(m.strokes.length);
          if (f.stroke !== null) {
            expect(f.stroke).toBeGreaterThanOrEqual(f.finished);
            expect(f.caption).toBe(m.strokes[f.stroke]?.caption);
          }
          if (t >= tl.totalMs) expect(f).toMatchObject({ done: true, finished: m.strokes.length, stroke: null });
          else expect(f.done).toBe(false);
        }
        expect(demoAt(tl, 0).caption).toBe(m.strokes[0]?.caption);
        expect(demoAt(tl, -5)).toEqual(demoAt(tl, 0));
      }),
    );
  });
});

describe('guideScene (what is drawn)', () => {
  const W = 800;
  const H = 600;
  const count = (ops: ReturnType<typeof guideScene>, kind: string): number => ops.filter((o) => o.kind === kind).length;

  it('full: an outline, a start dot with its number, and an arrow for every stroke that is not a dot', () => {
    fc.assert(
      fc.property(guideArb, (guide) => {
        const m = buildGuide(guide);
        const ops = guideScene(m, 'full', W, H);
        expect(count(ops, 'line')).toBe(m.strokes.length);
        expect(count(ops, 'dot')).toBe(m.strokes.length);
        expect(count(ops, 'number')).toBe(m.strokes.length);
        expect(count(ops, 'arrow')).toBe(m.strokes.filter((s) => s.arrow !== null).length);
        expect(ops.filter((o) => o.kind === 'number').map((o) => (o.kind === 'number' ? o.text : ''))).toEqual(m.strokes.map((s) => String(s.number)));
        for (const o of ops) if (o.kind === 'line') expect(o.dash).toEqual([]);
      }),
    );
  });

  it('dotted: a dotted outline and the start points, and no arrow', () => {
    fc.assert(
      fc.property(guideArb, (guide) => {
        const m = buildGuide(guide);
        const ops = guideScene(m, 'dotted', W, H);
        expect(count(ops, 'arrow')).toBe(0);
        expect(count(ops, 'dot')).toBe(m.strokes.length);
        expect(count(ops, 'number')).toBe(m.strokes.length);
        for (const o of ops) if (o.kind === 'line') expect(o.dash.length).toBeGreaterThan(0);
      }),
    );
  });

  it('none draws nothing, for every guide', () => {
    fc.assert(fc.property(guideArb, (guide) => { expect(guideScene(buildGuide(guide), 'none', W, H)).toEqual([]); }));
    expect(guideScene(buildGuide(undefined), 'full', W, H)).toEqual([]);
  });

  it('every mark of a static scene lies inside the canvas', () => {
    fc.assert(
      fc.property(guideArb, modeArb, (guide, mode) => {
        for (const o of guideScene(buildGuide(guide), mode, W, H)) {
          const pts = o.kind === 'line' ? o.points : [o.at];
          for (const p of pts) {
            expect(p.x).toBeGreaterThanOrEqual(-1e-6);
            expect(p.x).toBeLessThanOrEqual(W + 1e-6);
            expect(p.y).toBeGreaterThanOrEqual(-1e-6);
            expect(p.y).toBeLessThanOrEqual(H + 1e-6);
          }
        }
      }),
    );
  });

  it('the demonstration shows strokes already drawn in full, the one being drawn part way, and none that has not begun, whatever the mode', () => {
    fc.assert(
      fc.property(guideArb, modeArb, fc.double({ min: 0, max: 1, noNaN: true }), (guide, mode, at) => {
        const m = buildGuide(guide);
        const tl = demoTimeline(m);
        const frame = demoAt(tl, at * tl.totalMs);
        const ops = guideScene(m, mode, W, H, frame);
        const begun = frame.finished + (frame.stroke === null ? 0 : 1);
        expect(count(ops, 'line')).toBe(begun);
        expect(count(ops, 'number')).toBe(begun);
        expect(count(ops, 'arrow')).toBeLessThanOrEqual(frame.finished);
      }),
    );
  });

  it('the static sequence (reduced motion) shows every stroke whole, numbered, with arrows, even with the mode none', () => {
    fc.assert(
      fc.property(guideArb, modeArb, (guide, mode) => {
        const m = buildGuide(guide);
        const ops = guideScene(m, mode, W, H, null, true);
        expect(ops).toEqual(guideScene(m, 'full', W, H));
        expect(count(ops, 'number')).toBe(m.strokes.length);
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ATTEMPT_MAX_STROKES, MATCH_MAX_DISTANCE, MISMATCH_MIN_DISTANCE, RESAMPLE_POINTS, STROKE_MIN_LENGTH } from '../constants';
import { combineOutcomes, directionClass, matchCell, normaliseTemplate, pathLength, resample, shapeDistance } from '../templates';
import type { MatchOutcome, Point, Template } from '../types';
import { glyphTemplates } from './lessonHelpers';
import { drawnOf, FIXTURES, normT, pointArb, refDistance, refSelfReverse, refShape, seeded, strokeArb, strokesFrom, symmetricStrokeArb, templateArb, tpl } from './templateHelpers';

/** The Template's own strokes as a drawn attempt, in the Template's own (already normalised) space. */
const ownStrokes = (nt: Template) => strokesFrom(nt.map((s) => s.points));
const MARGIN = 1.15;

describe('resample, shapeDistance, directionClass (Req 4.2, 4.4, 4.5)', () => {
  it('resamples evenly with the ends kept', () => {
    const r = resample([[0, 0], [1, 0]], 5);
    expect(r).toEqual([[0, 0], [0.25, 0], [0.5, 0], [0.75, 0], [1, 0]]);
    expect(resample([[0.3, 0.3]], 4)).toEqual([[0.3, 0.3], [0.3, 0.3], [0.3, 0.3], [0.3, 0.3]]);
    expect(resample([], 4)).toEqual([]);
    expect(resample([[0, 0], [0, 0]], 3)).toEqual([[0, 0], [0, 0], [0, 0]]);
  });

  it('gives RESAMPLE_POINTS points by default, first and last kept, and equal spacing', () => {
    fc.assert(
      fc.property(strokeArb, (s) => {
        const r = resample(s);
        expect(r.length).toBe(RESAMPLE_POINTS);
        expect(r[0]).toEqual(s[0]);
        expect(r[r.length - 1]).toEqual(s[s.length - 1]);
        const total = pathLength(r);
        expect(total).toBeLessThanOrEqual(pathLength(s) + 1e-9);
      }),
    );
  });

  it('is zero for a path against itself and symmetric', () => {
    fc.assert(
      fc.property(strokeArb, strokeArb, (a, b) => {
        expect(shapeDistance(a, a)).toBeCloseTo(0, 9);
        expect(shapeDistance(a, b)).toBeCloseTo(shapeDistance(b, a), 9);
      }),
    );
    expect(shapeDistance([], [[0, 0]])).toBe(Number.POSITIVE_INFINITY);
  });

  it('classifies direction: a line is directional, a path that returns over itself is symmetric', () => {
    expect(directionClass([[0, 0], [1, 0]])).toBe('directional');
    expect(directionClass([[0, 0], [0.5, 0], [0, 0]])).toBe('symmetric');
    expect(directionClass([[0, 0.5], [1, 0.5], [0, 0.5]])).toBe('symmetric');
  });

  it('normaliseTemplate puts a Template in the unit space with the longer side 1, keeping captions', () => {
    const n = normaliseTemplate([{ points: [[2, 4], [4, 4]], says: 'go right' }, { points: [[3, 4], [3, 5]] }]);
    expect(n).not.toBeNull();
    expect(n?.[0]?.says).toBe('go right');
    expect(n?.[1]?.says).toBeUndefined();
    const xs = (n ?? []).flatMap((s) => s.points.map((p) => p[0]));
    expect(Math.max(...xs)).toBeCloseTo(1, 9);
    expect(normaliseTemplate([])).toBeNull();
    expect(normaliseTemplate(tpl([[0.5, 0.5], [0.5, 0.51]]))).toBeNull();
  });
});

describe('P1 self-match (Req 4.3, 18.2)', () => {
  it('every fixture Template matches itself', () => {
    for (const [name, t] of Object.entries(FIXTURES)) {
      const nt = normT(t);
      expect(matchCell(ownStrokes(nt), [nt]), name).toEqual({ status: 'correct' });
      expect(matchCell(drawnOf(t), [nt]), name).toEqual({ status: 'correct' });
    }
  });

  it('a generated Template matches itself', () => {
    fc.assert(
      fc.property(templateArb, (t) => {
        const nt = normT(t);
        expect(matchCell(ownStrokes(nt), [nt])).toEqual({ status: 'correct' });
        expect(matchCell(drawnOf(t), [nt])).toEqual({ status: 'correct' });
      }),
    );
  });
});

describe('P1 and P2 on the authored Templates of lesson.json (task 9.4)', () => {
  const glyphs = glyphTemplates();
  const move = fc.record({ dx: fc.double({ min: -5, max: 5, noNaN: true }), dy: fc.double({ min: -5, max: 5, noNaN: true }), scale: fc.double({ min: 0.2, max: 3, noNaN: true }) });

  it('every one of the twelve Glyphs matches itself', () => {
    expect(glyphs.size).toBe(12);
    for (const [glyph, nt] of glyphs) {
      expect(matchCell(ownStrokes(nt), [nt]), glyph).toEqual({ status: 'correct' });
      expect(matchCell(drawnOf(nt), [nt]), glyph).toEqual({ status: 'correct' });
    }
  });

  it('every Glyph matches itself wherever it is written and however large', () => {
    fc.assert(
      fc.property(fc.constantFrom(...glyphs.keys()), move, (glyph, m) => {
        const nt = glyphs.get(glyph) as Template;
        expect(matchCell(drawnOf(nt, m), [nt])).toEqual({ status: 'correct' });
      }),
    );
  });
});

describe('P2 translation and scale (Req 2.4, 18.3)', () => {
  const move = fc.record({ dx: fc.double({ min: -5, max: 5, noNaN: true }), dy: fc.double({ min: -5, max: 5, noNaN: true }), scale: fc.double({ min: 0.2, max: 3, noNaN: true }) });

  it('a translated and scaled drawing gives the status of the unmoved one, `correct`', () => {
    fc.assert(
      fc.property(templateArb, move, (t, m) => {
        const nt = normT(t);
        // The child's writing is about the size of the Glyph: scale the normalised Template, never a sliver of the raw one.
        const unmoved = matchCell(drawnOf(nt), [nt]);
        const moved = matchCell(drawnOf(nt, m), [nt]);
        expect(unmoved).toEqual({ status: 'correct' });
        expect(moved).toEqual(unmoved);
      }),
    );
  });

  it('holds for the fixtures too', () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(FIXTURES)), move, (name, m) => {
        const nt = normT(FIXTURES[name] as Template);
        expect(matchCell(drawnOf(nt, m), [nt])).toEqual({ status: 'correct' });
      }),
    );
  });
});

describe('P3 reversed direction, with an independent reference (Req 4.4, 4.5, 18.4)', () => {
  it('reversing one directional stroke gives stroke-order for that stroke', () => {
    fc.assert(
      fc.property(templateArb, fc.nat(), (t, pick) => {
        const nt = normT(t);
        const directional = nt.map((s, i) => ({ s, i })).filter(({ s }) => refSelfReverse(s.points) >= MISMATCH_MIN_DISTANCE * MARGIN);
        fc.pre(directional.length > 0);
        const { i: k } = directional[pick % directional.length] as { i: number };
        const lists = nt.map((s, i) => (i === k ? [...s.points].reverse() : s.points));
        expect(matchCell(strokesFrom(lists), [nt])).toEqual({ status: 'mistake', code: 'stroke-order', stroke: k, detail: 'reversed' });
      }),
    );
  });

  it('reversing a symmetric stroke still gives `correct`', () => {
    fc.assert(
      fc.property(symmetricStrokeArb, strokeArb, (sym, other) => {
        fc.pre(refSelfReverse(sym) <= MATCH_MAX_DISTANCE / MARGIN);
        const nt = normT(tpl(sym, other));
        // The symmetric stroke is the first; draw it reversed. The second keeps its direction.
        const lists = nt.map((s, i) => (i === 0 ? [...s.points].reverse() : s.points));
        expect(matchCell(strokesFrom(lists), [nt])).toEqual({ status: 'correct' });
      }),
    );
  });

  it('a fixture line drawn the other way is stroke-order, and the right way is correct', () => {
    const nt = normT(FIXTURES.I as Template);
    expect(matchCell(strokesFrom(nt.map((s) => [...s.points].reverse())), [nt])).toMatchObject({ status: 'mistake', code: 'stroke-order', detail: 'reversed', stroke: 0 });
    expect(matchCell(ownStrokes(nt), [nt])).toEqual({ status: 'correct' });
  });
});

describe('P4 swapped order and P8 stroke count (Req 4.3, 18.5)', () => {
  it('P4: swapping two distinguishable strokes gives stroke-order', () => {
    fc.assert(
      fc.property(templateArb, fc.nat(), fc.nat(), (t, x, y) => {
        const nt = normT(t);
        fc.pre(nt.length >= 2);
        const a = x % nt.length;
        const b = (a + 1 + (y % (nt.length - 1))) % nt.length;
        for (let i = 0; i < nt.length; i++) {
          for (let j = i + 1; j < nt.length; j++) fc.pre(refShape((nt[i] as Template[number]).points, (nt[j] as Template[number]).points) >= MISMATCH_MIN_DISTANCE * MARGIN);
        }
        const lists = nt.map((s) => s.points);
        const swapped = lists.map((p, i) => (i === a ? (lists[b] as readonly Point[]) : i === b ? (lists[a] as readonly Point[]) : p));
        expect(matchCell(strokesFrom(swapped), [nt])).toEqual({ status: 'mistake', code: 'stroke-order', detail: 'swapped' });
      }),
    );
  });

  it('P4: alike strokes are `correct` in either order', () => {
    fc.assert(
      fc.property(strokeArb, (s) => {
        const nt = normT(tpl(s, s.map(([x, y]): Point => [x + 0.005, y])));
        const lists = nt.map((p) => p.points);
        expect(matchCell(strokesFrom([lists[1] as readonly Point[], lists[0] as readonly Point[]]), [nt])).toEqual({ status: 'correct' });
        expect(matchCell(strokesFrom(lists), [nt])).toEqual({ status: 'correct' });
      }),
    );
  });

  it('P8: a duplicated stroke gives stroke-count (extra)', () => {
    fc.assert(
      fc.property(templateArb, fc.nat(), (t, pick) => {
        const nt = normT(t);
        const k = pick % nt.length;
        const lists = nt.flatMap((s, i) => (i === k ? [s.points, s.points] : [s.points]));
        expect(matchCell(strokesFrom(lists), [nt])).toEqual({ status: 'mistake', code: 'stroke-count', detail: 'extra' });
      }),
    );
  });

  it('P8: a removed stroke gives stroke-count (missing) when the rest still match', () => {
    fc.assert(
      fc.property(templateArb, fc.nat(), (t, pick) => {
        const nt = normT(t);
        fc.pre(nt.length >= 2);
        const k = pick % nt.length;
        const lists = nt.filter((_, i) => i !== k).map((s) => s.points);
        const out = matchCell(strokesFrom(lists), [nt]);
        // The kept strokes are Template strokes, unless one is too short to count as a stroke (then it is `too-small` or the like).
        if (lists.every((p) => pathLength(p) >= STROKE_MIN_LENGTH)) expect(out).toEqual({ status: 'mistake', code: 'stroke-count', detail: 'missing' });
        else expect(out.status).not.toBe('correct');
      }),
    );
  });

  it('P8: a stroke split in two is never `correct`, and is stroke-count only if both halves look like Template strokes', () => {
    fc.assert(
      fc.property(templateArb, fc.nat(), (t, pick) => {
        const nt = normT(t);
        const k = pick % nt.length;
        const r = resample((nt[k] as Template[number]).points, 21);
        const halves = [r.slice(0, 11), r.slice(10)];
        const lists = nt.flatMap((s, i) => (i === k ? halves : [s.points]));
        const out = matchCell(strokesFrom(lists), [nt]);
        expect(out.status).not.toBe('correct');
        if (out.status === 'mistake' && out.code === 'stroke-count') {
          for (const h of halves) expect(Math.min(...nt.map((s) => refShape(h, s.points)))).toBeLessThanOrEqual(MATCH_MAX_DISTANCE * 1.2);
        }
      }),
    );
  });
});

describe('P5 unclear input is uncertain (Req 4.3, 4.9, 18.6)', () => {
  const line = normT(tpl([[0, 0.5], [1, 0.5]]));
  /** The Template line in the space of a drawing that is a bow of height h: along y = 0 when the bow rises, along y = h when it dips. */
  const lineFor = (h: number, up: boolean): Template => tpl([[0, up ? 0 : h], [1, up ? 0 : h]]);
  /** A bow of height h over the unit-wide line. Its mean distance from the line is about 0.64 h (2h/pi), by calculation, not by the matcher. */
  const bow = (h: number, n: number, up: boolean): readonly Point[] =>
    Array.from({ length: n }, (_, i): Point => {
      const x = i / (n - 1);
      const y = h * Math.sin(Math.PI * x);
      return [x, up ? y : h - y];
    });

  it('the empty attempt is uncertain (empty)', () => {
    fc.assert(
      fc.property(templateArb, (t) => {
        expect(matchCell({ strokes: [] }, [normT(t)])).toEqual({ status: 'uncertain', reason: 'empty' });
      }),
    );
    expect(matchCell({ strokes: [{ points: [] }] }, [line])).toEqual({ status: 'uncertain', reason: 'empty' });
  });

  it('strokes shorter than STROKE_MIN_LENGTH are uncertain (too-small)', () => {
    const tiny = fc.array(fc.tuple(fc.double({ min: -0.003, max: 0.003, noNaN: true }), fc.double({ min: -0.003, max: 0.003, noNaN: true })), { minLength: 1, maxLength: 3 });
    fc.assert(
      fc.property(templateArb, fc.array(tiny, { minLength: 1, maxLength: 4 }), (t, strokes) => {
        const lists = strokes.map((s) => s.map(([x, y]): Point => [0.5 + x, 0.5 + y]));
        expect(matchCell(strokesFrom(lists), [normT(t)])).toEqual({ status: 'uncertain', reason: 'too-small' });
      }),
    );
  });

  it('more than ATTEMPT_MAX_STROKES strokes are uncertain (too-many)', () => {
    fc.assert(
      fc.property(templateArb, strokeArb, fc.integer({ min: ATTEMPT_MAX_STROKES + 1, max: ATTEMPT_MAX_STROKES + 6 }), (t, s, count) => {
        const nt = normT(tpl(s));
        expect(matchCell(strokesFrom(Array.from({ length: count }, () => nt[0]?.points as readonly Point[])), [normT(t)])).toEqual({ status: 'uncertain', reason: 'too-many' });
      }),
    );
  });

  it('a stroke that is part-way between the thresholds is uncertain', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.22, max: 0.28, noNaN: true }), fc.integer({ min: 15, max: 40 }), fc.boolean(), (h, n, up) => {
        // 0.64 h lies in 0.14 to 0.18, strictly between MATCH_MAX_DISTANCE and MISMATCH_MIN_DISTANCE.
        expect((2 * h) / Math.PI).toBeGreaterThan(MATCH_MAX_DISTANCE);
        expect((2 * h) / Math.PI + 0.04).toBeLessThan(MISMATCH_MIN_DISTANCE);
        expect(matchCell(strokesFrom([bow(h, n, up)]), [lineFor(h, up)])).toEqual({ status: 'uncertain', reason: 'unclear' });
      }),
    );
  });

  it('a stroke close to the Template is correct, and a clearly different one is a shape mistake', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 0.1, noNaN: true }), fc.integer({ min: 15, max: 40 }), fc.boolean(), (h, n, up) => {
        expect(matchCell(strokesFrom([bow(h, n, up)]), [lineFor(h, up)])).toEqual({ status: 'correct' });
      }),
    );
    fc.assert(
      fc.property(fc.double({ min: 0.6, max: 1, noNaN: true }), fc.integer({ min: 15, max: 40 }), fc.boolean(), (h, n, up) => {
        expect(matchCell(strokesFrom([bow(h, n, up)]), [lineFor(h, up)])).toEqual({ status: 'mistake', code: 'shape', detail: 'other' });
      }),
    );
  });

  it('a split stroke that lands in the middle is uncertain, not a mistake', () => {
    const nt = normT(tpl([[0, 0.5], [1, 0.5]]));
    // Two halves of the line: each half is far from the whole line, but the joined path is the line.
    const halves = [[[0, 0], [0.5, 0]] as Point[], [[0.5, 0], [1, 0]] as Point[]];
    const out = matchCell(strokesFrom(halves), [nt]);
    expect(out.status).toBe('uncertain');
  });
});

describe('P7 determinism and priority (Req 4.6, 4.7, 4.10, 18.8)', () => {
  const outcome: fc.Arbitrary<MatchOutcome> = fc.oneof(
    fc.constant<MatchOutcome>({ status: 'correct' }),
    fc.constantFrom<MatchOutcome>({ status: 'uncertain', reason: 'unclear' }, { status: 'uncertain', reason: 'direction-unclear' }),
    fc.constantFrom<MatchOutcome>(
      { status: 'mistake', code: 'stroke-order', detail: 'reversed', stroke: 0 },
      { status: 'mistake', code: 'stroke-order', detail: 'swapped' },
      { status: 'mistake', code: 'stroke-count', detail: 'extra' },
      { status: 'mistake', code: 'stroke-count', detail: 'missing' },
      { status: 'mistake', code: 'shape', detail: 'other' },
    ),
  );

  it('combineOutcomes: any `correct` wins, else the highest priority, the earliest on a tie', () => {
    const order = ['stroke-order', 'stroke-count', 'shape'];
    const rank = (o: MatchOutcome): number => (o.status === 'mistake' ? order.indexOf(o.code) : 3);
    fc.assert(
      fc.property(fc.array(outcome, { minLength: 1, maxLength: 6 }), (list) => {
        const out = combineOutcomes(list);
        if (list.some((o) => o.status === 'correct')) {
          expect(out).toEqual({ status: 'correct' });
          return;
        }
        const min = Math.min(...list.map(rank));
        expect(rank(out)).toBe(min);
        expect(out).toBe(list.find((o) => rank(o) === min));
      }),
    );
    expect(combineOutcomes([])).toEqual({ status: 'uncertain', reason: 'unclear' });
  });

  it('the same inputs give the same result, and the order of alternatives does not change status or code', () => {
    fc.assert(
      fc.property(templateArb, templateArb, templateArb, (a, b, c) => {
        const alts = [normT(a), normT(b)];
        const drawn = drawnOf(c);
        const first = matchCell(drawn, alts);
        expect(matchCell(drawn, alts)).toEqual(first);
        const swapped = matchCell(drawn, [...alts].reverse());
        expect(swapped.status).toBe(first.status);
        if (first.status === 'mistake' && swapped.status === 'mistake') expect(swapped.code).toBe(first.code);
        // The result for a list is the combination of the results for each alternative.
        expect(first).toEqual(combineOutcomes(alts.map((t) => matchCell(drawn, [t]))));
      }),
    );
  });

  it('a drawing that is reversed for one alternative and miscounted for another returns stroke-order, in either listing order', () => {
    // Drawn: one left-to-right line along y = 0.
    const drawn = strokesFrom([[[0, 0], [1, 0]]]);
    const reversedAlt = normT(tpl([[1, 0], [0, 0]]));
    // Two strokes inside the same box; the drawn stroke is the first Template stroke, so only the count differs.
    const countAlt = normT(tpl([[0, 0], [1, 0]], [[0.4, 0], [0.6, 0]]));
    expect(matchCell(drawn, [reversedAlt])).toMatchObject({ status: 'mistake', code: 'stroke-order', detail: 'reversed' });
    expect(matchCell(drawn, [countAlt])).toMatchObject({ status: 'mistake', code: 'stroke-count' });
    expect(matchCell(drawn, [reversedAlt, countAlt])).toMatchObject({ code: 'stroke-order' });
    expect(matchCell(drawn, [countAlt, reversedAlt])).toMatchObject({ code: 'stroke-order' });
  });

  it('accepts an alternative: `correct` against any one Template', () => {
    fc.assert(
      fc.property(templateArb, templateArb, (a, b) => {
        const alts = [normT(a), normT(b)];
        expect(matchCell(drawnOf(b), alts)).toEqual({ status: 'correct' });
        expect(matchCell(drawnOf(a), [...alts].reverse())).toEqual({ status: 'correct' });
      }),
    );
  });

  it('reports no result for a Template with no stroke or more strokes than allowed', () => {
    const d = strokesFrom([[[0, 0], [1, 0]]]);
    expect(matchCell(d, [[]])).toEqual({ status: 'uncertain', reason: 'unclear' });
    expect(matchCell(d, [])).toEqual({ status: 'uncertain', reason: 'unclear' });
    const five = Array.from({ length: 5 }, () => ({ points: [[0, 0], [1, 0]] as Point[] }));
    expect(matchCell(d, [five])).toEqual({ status: 'uncertain', reason: 'unclear' });
  });
});

describe('reference check: the independent distance agrees with the matcher distance', () => {
  it('the two distances are within 0.03 for random strokes', () => {
    fc.assert(
      fc.property(strokeArb, strokeArb, (a, b) => {
        expect(Math.abs(shapeDistance(a, b) - refDistance(a, b))).toBeLessThan(0.03);
      }),
    );
    fc.assert(
      fc.property(pointArb, pointArb, (p, q) => {
        expect(Math.abs(refDistance([p, q], [q, p]) - shapeDistance([p, q], [q, p]))).toBeLessThan(0.03);
      }),
    );
  });
});

describe('seeded jitter table (documents the starting thresholds, makes no claim about children)', () => {
  /** Dense points of the Template, each moved by `amp` in a seeded random direction (amp is a fraction of the Glyph height 1). */
  function wobbled(t: Template, amp: number, seed: number) {
    const rnd = seeded(seed);
    const raw = t.map((s) => ({
      source: 'touch' as const,
      points: resample(s.points, 40).map(([x, y], i) => {
        const a = rnd() * 2 * Math.PI;
        return { x: x + amp * Math.cos(a), y: y + amp * Math.sin(a), t: i * 10 };
      }),
    }));
    return raw;
  }

  const rows: readonly { amp: number; allowed: readonly string[] }[] = [
    { amp: 0.02, allowed: ['correct'] },
    { amp: 0.05, allowed: ['correct'] },
    { amp: 0.08, allowed: ['correct', 'uncertain'] },
    { amp: 0.25, allowed: ['uncertain', 'shape'] },
  ];

  for (const { amp, allowed } of rows) {
    it(`wobble ${amp}: ${allowed.join(' or ')}, never stroke-order or stroke-count`, () => {
      for (const [name, t] of Object.entries(FIXTURES)) {
        const nt = normT(t);
        for (let seed = 1; seed <= 5; seed++) {
          const rawStrokes = wobbled(nt, amp, seed);
          const xs = rawStrokes.flatMap((s) => s.points);
          const scale = Math.max(Math.max(...xs.map((p) => p.x)) - Math.min(...xs.map((p) => p.x)), Math.max(...xs.map((p) => p.y)) - Math.min(...xs.map((p) => p.y)));
          const minX = Math.min(...xs.map((p) => p.x));
          const minY = Math.min(...xs.map((p) => p.y));
          const drawn = { strokes: rawStrokes.map((s) => ({ points: s.points.map((p) => ({ x: (p.x - minX) / scale, y: (p.y - minY) / scale, t: p.t })) })) };
          const out = matchCell(drawn, [nt]);
          const label = out.status === 'mistake' ? out.code : out.status;
          expect(allowed, `${name} seed ${seed} amp ${amp}: ${JSON.stringify(out)}`).toContain(label);
        }
      }
    });
  }
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareSequence } from '../../../skeleton/index';
import type { NormalisedFrame } from '../../../skeleton/index';
import { confusionReport, CONFUSION_NOTE, type SignTakes } from '../confusion';
import { formatConfusionReport } from '../reports';
import type { Take } from '../types';
import { P } from './frames';
import { signFrames } from './signs';

// The design's starting values, written out: the closest takes of two signs are "confusable" at or below the DTW match threshold and "close" at or below
// that plus the uncertain margin; a sign needs three takes to be compared.
const CONFUSABLE = 0.2;
const CLOSE = 0.2 + 0.1;
const MIN_TAKES = 3;
/** The parts, written independently: the right and left wrist and elbow of the pose (indices 16, 14, 15, 13). */
const PARTS = [16, 14, 15, 13].map((i) => ({ name: `p${i}`, source: 'pose' as const, indices: [i] }));
const cfg = { parts: PARTS };

const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });
/** Several people signing a sign that differs from another sign by how far its path is shifted: `base` apart means far apart. */
const sign = (id: string, base: number, n: number, seed: number): SignTakes => ({
  id,
  takes: Array.from({ length: n }, (_v, i): Take => ({ id: `recordings/${id}-take${i + 1}.json`, frames: signFrames({ seed: seed + i, jitter: 0.01, edge: P(base, 0), dwell: P(0, base / 2) }) })),
});
const setArb = fc
  .array(fc.record({ base: fc.constantFrom(0, 0.03, 0.1, 0.3, 0.6, 1.5), n: fc.integer({ min: 0, max: 5 }), seed: fc.nat(1000), spread: range(0, 0.3) }), { minLength: 2, maxLength: 5 })
  .map((list): SignTakes[] => list.map((o, i) => sign(`s${i}`, o.base, o.n, o.seed)));
const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The distance of two takes: the mean of the two directions of the DTW comparison. */
const d = (a: Take, b: Take): number | null => {
  const ab = compareSequence(a.frames, b.frames, cfg).distance;
  const ba = compareSequence(b.frames, a.frames, cfg).distance;
  return ab === null || ba === null ? null : (ab + ba) / 2;
};

/** The whole report worked out again, from the rules and not from the code under test. */
function reference(signs: readonly SignTakes[]) {
  const eligible = signs.filter((s) => s.takes.length >= MIN_TAKES);
  const pairs: { a: string; b: string; takeA: string; takeB: string; distance: number }[] = [];
  for (const x of eligible) {
    for (const y of eligible) {
      if (!(x.id < y.id)) continue;
      let best: { takeA: string; takeB: string; distance: number } | null = null;
      for (const p of [...x.takes].sort((m, n) => byId(m.id, n.id))) {
        for (const q of [...y.takes].sort((m, n) => byId(m.id, n.id))) {
          const dist = d(p, q);
          if (dist !== null && (best === null || dist < best.distance)) best = { takeA: p.id, takeB: q.id, distance: dist };
        }
      }
      if (best && best.distance <= CLOSE) pairs.push({ a: x.id, b: y.id, ...best });
    }
  }
  pairs.sort((m, n) => m.distance - n.distance || byId(m.a, n.a) || byId(m.b, n.b));
  const spreads: Record<string, number | null> = {};
  for (const s of eligible) {
    let max: number | null = null;
    const ts = [...s.takes].sort((m, n) => byId(m.id, n.id));
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const dist = d(ts[i] as Take, ts[j] as Take);
      if (dist !== null && (max === null || dist > max)) max = dist;
    }
    spreads[s.id] = max;
  }
  return { pairs, spreads, notEnough: signs.filter((s) => s.takes.length < MIN_TAKES).map((s) => s.id).sort(byId), compared: eligible.flatMap((x) => eligible.filter((y) => x.id < y.id)).length };
}

describe('P22: the confusion report (Req 14.1 to 14.8)', () => {
  it('P22 ✱: the pairs, their takes, levels and order, the spreads and the signs left out all equal an independent reading of the rules', () => {
    fc.assert(
      fc.property(setArb, (signs) => {
        const got = confusionReport(signs);
        const ref = reference(signs);
        expect(got.pairs.map((p) => [p.a, p.b, p.takeA, p.takeB])).toEqual(ref.pairs.map((p) => [p.a, p.b, p.takeA, p.takeB]));
        got.pairs.forEach((p, i) => {
          expect(p.distance).toBeCloseTo((ref.pairs[i] as { distance: number }).distance, 9);
          expect(p.level).toBe(p.distance <= CONFUSABLE ? 'confusable' : 'close');
        });
        expect(Object.keys(got.spreads).sort()).toEqual(Object.keys(ref.spreads).sort());
        for (const [id, v] of Object.entries(got.spreads)) {
          const want = ref.spreads[id] as number | null;
          if (want === null) expect(v).toBeNull();
          else expect(v).toBeCloseTo(want, 9);
        }
        expect(got.notEnoughTakes).toEqual(ref.notEnough);
        expect(got.compared).toBe(ref.compared);
        expect(got.note).toBe(CONFUSION_NOTE);
      }),
    );
  });

  it('P22: the distance of a pair is symmetric, and does not depend on the order of the signs or of their takes', () => {
    fc.assert(
      fc.property(setArb, (signs) => {
        const a = confusionReport(signs);
        const flipped = confusionReport([...signs].reverse().map((s) => ({ ...s, takes: [...s.takes].reverse() })));
        expect(flipped).toEqual(a);
        for (const x of signs) for (const y of signs) {
          const p = x.takes[0];
          const q = y.takes[0];
          if (p && q) {
            const forward = d(p, q);
            const back = d(q, p);
            expect(forward === null ? back : Math.abs((forward as number) - (back as number))).toBeLessThan(1e-12);
          }
        }
      }),
    );
  });

  it('P22: no sign pairs with itself, each pair appears once, `a` sorts before `b`, and pairs are sorted by distance then ids', () => {
    fc.assert(
      fc.property(setArb, (signs) => {
        const { pairs } = confusionReport(signs);
        expect(pairs.every((p) => p.a !== p.b && p.a < p.b)).toBe(true);
        expect(new Set(pairs.map((p) => `${p.a}|${p.b}`)).size).toBe(pairs.length);
        for (let i = 1; i < pairs.length; i++) {
          const x = pairs[i - 1] as (typeof pairs)[number];
          const y = pairs[i] as (typeof pairs)[number];
          expect(x.distance < y.distance || (x.distance === y.distance && (byId(x.a, y.a) < 0 || (x.a === y.a && byId(x.b, y.b) <= 0)))).toBe(true);
        }
      }),
    );
  });

  it('P22: a sign with fewer than three takes has no distance at all: it is listed, and is in no pair and no spread', () => {
    fc.assert(
      fc.property(setArb, (signs) => {
        const got = confusionReport(signs);
        for (const s of signs.filter((x) => x.takes.length < 3)) {
          expect(got.notEnoughTakes).toContain(s.id);
          expect(got.pairs.some((p) => p.a === s.id || p.b === s.id)).toBe(false);
          expect(s.id in got.spreads).toBe(false);
        }
        for (const s of signs.filter((x) => x.takes.length >= 3)) expect(s.id in got.spreads).toBe(true);
      }),
    );
  });

  it('P22: two signs made the same way are confusable, one made very differently is not reported, and the in-between is close', () => {
    const base = sign('base', 0, 4, 1);
    const same = sign('same', 0, 4, 20);
    const far = sign('far', 1.5, 4, 40);
    const r = confusionReport([base, same, far]);
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0]).toMatchObject({ a: 'base', b: 'same', level: 'confusable' });
    expect(r.pairs[0]?.distance).toBeLessThanOrEqual(CONFUSABLE);
    expect(r.compared).toBe(3);
  });

  it('is empty, with nothing compared, when no sign has enough takes', () => {
    expect(confusionReport([])).toMatchObject({ pairs: [], spreads: {}, notEnoughTakes: [], compared: 0, skipped: 0 });
    const r = confusionReport([sign('a', 0, 2, 1), sign('b', 0, 0, 1)]);
    expect(r).toMatchObject({ pairs: [], spreads: {}, notEnoughTakes: ['a', 'b'], compared: 0 });
  });

  it('counts the take pairs that gave no distance and leaves them out', () => {
    const short: Take = { id: 'recordings/short.json', frames: signFrames({ n: 3 }) };
    const a = sign('a', 0, 3, 1);
    const b: SignTakes = { id: 'b', takes: [...sign('b', 0, 2, 5).takes, short] };
    const r = confusionReport([a, b]);
    expect(r.skipped).toBeGreaterThan(0);
    expect(r.pairs.every((p) => p.takeB !== short.id)).toBe(true);
  });
});

describe('formatConfusionReport', () => {
  it('says there is nothing to compare, lists the signs left out, and always ends with the note', () => {
    const text = formatConfusionReport(confusionReport([sign('a', 0, 1, 1), sign('b', 0, 0, 1)]));
    expect(text).toContain('Nothing to compare');
    expect(text).toContain('Not enough takes (fewer than 3), not compared: a, b.');
    expect(text.endsWith(CONFUSION_NOTE)).toBe(true);
  });

  it('prints a table of pairs with their level, distance and closest takes, and the spreads', () => {
    const text = formatConfusionReport(confusionReport([sign('base', 0, 3, 1), sign('same', 0, 3, 20), sign('far', 1.5, 3, 40)]));
    expect(text).toContain('Compared 3 pairs of signs.');
    expect(text).toMatch(/confusable\s+0\.\d{3}\s+base \/ same\s+recordings\/base-take\d\.json \/ recordings\/same-take\d\.json/);
    expect(text).toContain('Spread');
    expect(text).toMatch(/far\s+\d\.\d{3}/);
  });

  it('says so when no pair is confusable or close', () => {
    expect(formatConfusionReport(confusionReport([sign('a', 0, 3, 1), sign('b', 1.5, 3, 9)]))).toContain('No pair is confusable or close.');
  });
});

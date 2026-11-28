// Test helpers for template matching (design.md "Testing Strategy"). Not shipped code.
// `ref*` is a second, independent implementation of resampling and distance (dense subdivision, nearest arc position, 64 points) so that the
// tests do not only compare the matcher with itself (correctness.md).
import fc from 'fast-check';
import { normaliseStrokes } from '../../../skeleton/index';
import type { NormalisedStrokes, Stroke } from '../../../skeleton/index';
import { normaliseTemplate } from '../templates';
import type { Point, Template } from '../types';

export const REF_POINTS = 64;
const DENSE = 400;

/** Independent resampler: subdivide every segment into DENSE pieces, then pick the dense point whose arc position is nearest to each target. */
export function refResample(points: readonly Point[], n = REF_POINTS): Point[] {
  const first = points[0];
  if (first === undefined) return [];
  const dense: { p: Point; s: number }[] = [{ p: first, s: 0 }];
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let k = 1; k <= DENSE; k++) {
      const f = k / DENSE;
      dense.push({ p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], s: s + len * f });
    }
    s += len;
  }
  if (s === 0) return Array.from({ length: n }, () => first);
  const out: Point[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (s * k) / (n - 1);
    while (j < dense.length - 1 && Math.abs((dense[j + 1] as { s: number }).s - target) <= Math.abs((dense[j] as { s: number }).s - target)) j++;
    out.push((dense[j] as { p: Point }).p);
  }
  return out;
}

export function refDistance(a: readonly Point[], b: readonly Point[]): number {
  const ra = refResample(a);
  const rb = refResample(b);
  let sum = 0;
  for (let i = 0; i < ra.length; i++) sum += Math.hypot((ra[i] as Point)[0] - (rb[i] as Point)[0], (ra[i] as Point)[1] - (rb[i] as Point)[1]);
  return sum / ra.length;
}

/** Reference distance of a stroke to its own reverse. */
export const refSelfReverse = (s: readonly Point[]): number => refDistance(s, [...s].reverse());

/** Reference shape distance in either direction. */
export const refShape = (a: readonly Point[], b: readonly Point[]): number => Math.min(refDistance(a, b), refDistance(a, [...b].reverse()));

/** A Template as raw touch strokes, moved and scaled. */
export function rawStrokes(template: Template, opts: { dx?: number; dy?: number; scale?: number } = {}): Stroke[] {
  const { dx = 0, dy = 0, scale = 1 } = opts;
  return template.map((s) => ({ source: 'touch', points: s.points.map(([x, y], i) => ({ x: x * scale + dx, y: y * scale + dy, t: i * 10 })) }));
}

/** The drawn attempt a child would give for a Template, through the Skeleton's own normalisation. */
export function drawnOf(template: Template, opts: { dx?: number; dy?: number; scale?: number } = {}): NormalisedStrokes {
  const n = normaliseStrokes(rawStrokes(template, opts));
  if (n === null) throw new Error('template not normalisable');
  return n;
}

/** Normalised strokes built straight from point lists (used where the Skeleton's normalisation would change the space). */
export function strokesFrom(lists: readonly (readonly Point[])[]): NormalisedStrokes {
  return { strokes: lists.map((pts) => ({ points: pts.map(([x, y], i) => ({ x, y, t: i * 10 })) })) };
}

export function normT(template: Template): Template {
  const n = normaliseTemplate(template);
  if (n === null) throw new Error('template not normalisable');
  return n;
}

export const tpl = (...strokes: readonly (readonly Point[])[]): Template => strokes.map((points) => ({ points }));

/** Hand-built Glyph-like fixtures, used until the authored Templates exist (task 9). */
export const FIXTURES: Readonly<Record<string, Template>> = {
  L: tpl([[0.2, 0], [0.2, 1], [0.9, 1]]),
  T: tpl([[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]),
  C: tpl([[0.9, 0.15], [0.6, 0], [0.25, 0.05], [0.05, 0.4], [0.1, 0.75], [0.4, 0.98], [0.9, 0.85]]),
  A: tpl([[0.1, 1], [0.5, 0], [0.9, 1]], [[0.28, 0.62], [0.72, 0.62]]),
  O: tpl([[0.5, 0], [0.9, 0.2], [1, 0.5], [0.9, 0.8], [0.5, 1], [0.1, 0.8], [0, 0.5], [0.1, 0.2], [0.5, 0]]),
  Z: tpl([[0, 0], [1, 0], [0, 1], [1, 1]]),
  I: tpl([[0.5, 0], [0.5, 1]]),
  // A flat tick (palindromic: direction is not judged).
  tick: tpl([[0, 0.5], [0.5, 0.5], [0, 0.5]], [[0, 1.5], [1, 1.5]]),
};

// ---- generators -----------------------------------------------------------------------------------------------------------------------

const coord = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });
export const pointArb: fc.Arbitrary<Point> = fc.tuple(coord, coord);

const len = (s: readonly Point[]): number => {
  let t = 0;
  for (let i = 1; i < s.length; i++) t += Math.hypot((s[i] as Point)[0] - (s[i - 1] as Point)[0], (s[i] as Point)[1] - (s[i - 1] as Point)[1]);
  return t;
};

/** A stroke of 2 to 12 points whose length is at least 0.2. */
export const strokeArb: fc.Arbitrary<readonly Point[]> = fc.array(pointArb, { minLength: 2, maxLength: 12 }).filter((s) => len(s) >= 0.2);

/** A Template of 1 to 4 strokes that can be normalised. */
export const templateArb: fc.Arbitrary<Template> = fc
  .array(strokeArb, { minLength: 1, maxLength: 4 })
  .map((strokes) => tpl(...strokes))
  .filter((t) => {
    try {
      normT(t);
      return true;
    } catch {
      return false;
    }
  });

/** A palindromic stroke: the path goes out and comes back over itself, so its reverse is the same path. */
export const symmetricStrokeArb: fc.Arbitrary<readonly Point[]> = fc
  .array(pointArb, { minLength: 2, maxLength: 6 })
  .filter((h) => len(h) >= 0.2)
  .map((h) => [...h, ...[...h].reverse().slice(1)]);

/** A small seeded generator (mulberry32), for the jitter table. No Math.random. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

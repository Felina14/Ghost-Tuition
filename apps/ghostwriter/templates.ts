// Template matching (design.md "Template matching", Req 4). Pure and deterministic: no clock, random source, network or Lesson_State.
// Everything here works in the normalised space of `normaliseStrokes` (the whole Glyph's longer bounding-box side is 1).
import { normaliseStrokes } from '../../skeleton/index';
import type { NormalisedStroke, NormalisedStrokes, Stroke } from '../../skeleton/index';
import {
  ATTEMPT_MAX_STROKES,
  MATCH_MAX_DISTANCE,
  MAX_TEMPLATE_STROKES,
  MISMATCH_MIN_DISTANCE,
  RESAMPLE_POINTS,
  STROKE_MIN_LENGTH,
} from './constants';
import type { DirectionClass, MatchOutcome, Point, Template } from './types';

/** Length of a polyline. 0 for no point or one point. */
export function pathLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return total;
}

/**
 * Resamples a polyline to `n` points spaced evenly along its length, first and last point kept. A polyline with one point, or with no
 * length, gives `n` copies of its first point. No points give no points.
 */
export function resample(points: readonly Point[], n: number = RESAMPLE_POINTS): readonly Point[] {
  const first = points[0];
  if (first === undefined || n < 1) return [];
  const total = pathLength(points);
  if (n === 1 || total === 0) return Array.from({ length: n }, () => first);
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    cum.push((cum[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const out: Point[] = [first];
  let seg = 0;
  for (let k = 1; k < n - 1; k++) {
    const target = (total * k) / (n - 1);
    while (seg < points.length - 2 && (cum[seg + 1] as number) < target) seg++;
    const a = points[seg] as Point;
    const b = points[seg + 1] as Point;
    const len = (cum[seg + 1] as number) - (cum[seg] as number);
    const f = len === 0 ? 0 : (target - (cum[seg] as number)) / len;
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  out.push(points[points.length - 1] as Point);
  return out;
}

/** Mean distance of the points of two paths of equal length, taken pairwise. */
function meanDistance(a: readonly Point[], b: readonly Point[]): number {
  if (a.length === 0 || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i] as Point;
    const q = b[i] as Point;
    sum += Math.hypot(p[0] - q[0], p[1] - q[1]);
  }
  return sum / a.length;
}

/** The Shape_Distance: both paths resampled to RESAMPLE_POINTS, then the mean distance of corresponding points. Infinite for an empty path. */
export function shapeDistance(a: readonly Point[], b: readonly Point[]): number {
  return meanDistance(resample(a), resample(b));
}

/**
 * Whether a stroke's direction can be judged. `symmetric`: the stroke is within MATCH_MAX_DISTANCE of its own reverse (a flat tick, a path that returns over itself),
 * so direction is not judged. `directional`: at least MISMATCH_MIN_DISTANCE from its reverse, so direction is clear. `weak`: in between.
 */
export function directionClass(stroke: readonly Point[]): DirectionClass {
  const r = resample(stroke);
  return classOf(meanDistance(r, [...r].reverse()));
}

function classOf(selfReverseDistance: number): DirectionClass {
  if (selfReverseDistance <= MATCH_MAX_DISTANCE) return 'symmetric';
  if (selfReverseDistance >= MISMATCH_MIN_DISTANCE) return 'directional';
  return 'weak';
}

/**
 * Puts a Template in the same space as a drawn attempt, by the Skeleton's own `normaliseStrokes` (points get `t = index`). Done once, when
 * the Item's data is read. Null when the Template is empty or too small to normalise.
 */
export function normaliseTemplate(template: Template): Template | null {
  const strokes: Stroke[] = template.map((s) => ({ source: 'touch', points: s.points.map(([x, y], i) => ({ x, y, t: i })) }));
  const out = normaliseStrokes(strokes);
  if (out === null) return null;
  return template.map((s, i) => {
    const points = (out.strokes[i] as NormalisedStroke).points.map((p): Point => [p.x, p.y]);
    return s.says === undefined ? { points } : { points, says: s.says };
  });
}

/** The point lists of a drawn attempt, dropping strokes with no point. */
export function drawnPoints(drawn: NormalisedStrokes): readonly (readonly Point[])[] {
  return drawn.strokes.map((s) => s.points.map((p): Point => [p.x, p.y])).filter((p) => p.length > 0);
}

const RANK: Readonly<Record<string, number>> = { 'stroke-order': 0, 'stroke-count': 1, shape: 2 };

/** The place of a non-`correct` outcome in the fixed priority: stroke-order, stroke-count, shape, uncertain (Req 4.7). */
function rank(o: MatchOutcome): number {
  return o.status === 'mistake' ? (RANK[o.code] as number) : 3;
}

/** Combines the outcomes of the alternative Templates of one Cell: any `correct` wins, else the highest priority, the earliest on a tie. */
export function combineOutcomes(outcomes: readonly MatchOutcome[]): MatchOutcome {
  if (outcomes.some((o) => o.status === 'correct')) return { status: 'correct' };
  let best: MatchOutcome | undefined;
  for (const o of outcomes) if (best === undefined || rank(o) < rank(best)) best = o;
  return best ?? { status: 'uncertain', reason: 'unclear' };
}

function permutations(m: number): readonly (readonly number[])[] {
  const out: number[][] = [];
  const walk = (prefix: number[], rest: number[]): void => {
    if (rest.length === 0) {
      out.push(prefix);
      return;
    }
    rest.forEach((v, i) => walk([...prefix, v], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  walk([], Array.from({ length: m }, (_, i) => i));
  return out;
}

/** Judges the drawn strokes against one Template. `drawn` holds the resampled drawn strokes, `raw` the same strokes before resampling. */
function matchOne(raw: readonly (readonly Point[])[], drawn: readonly (readonly Point[])[], template: Template): MatchOutcome {
  const m = template.length;
  const n = drawn.length;
  if (m === 0 || m > MAX_TEMPLATE_STROKES) return { status: 'uncertain', reason: 'unclear' };
  const tRaw = template.map((s) => s.points);
  const t = tRaw.map((p) => resample(p));
  const tRev = t.map((p) => [...p].reverse());
  // fwd[i][j]: drawn stroke i against Template stroke j as written; shape[i][j]: the better of that and the reversed Template stroke.
  const fwd = drawn.map((d) => t.map((tj) => meanDistance(d, tj)));
  const shape = drawn.map((d, i) => t.map((_, j) => Math.min(fwd[i]?.[j] as number, meanDistance(d, tRev[j] as readonly Point[]))));
  const at = (matrix: readonly (readonly number[])[], i: number, j: number): number => (matrix[i] as readonly number[])[j] as number;

  if (n === m) {
    const cost = (perm: readonly number[]): number => perm.reduce((worst, j, i) => Math.max(worst, at(shape, i, j)), 0);
    const perms = permutations(m);
    const idCost = cost(perms[0] as readonly number[]);
    // Best assignment: the first of the minimal cost in lexicographic order, so the identity wins a tie (Req 4.6, design step 3.2).
    let bestCost = idCost;
    for (const perm of perms) {
      const c = cost(perm);
      if (c < bestCost) bestCost = c;
    }
    if (idCost >= MISMATCH_MIN_DISTANCE || idCost > MATCH_MAX_DISTANCE) {
      if (bestCost <= MATCH_MAX_DISTANCE) return { status: 'mistake', code: 'stroke-order', detail: 'swapped' };
      if (idCost >= MISMATCH_MIN_DISTANCE && bestCost >= MISMATCH_MIN_DISTANCE) return { status: 'mistake', code: 'shape', detail: 'other' };
      return { status: 'uncertain', reason: 'unclear' };
    }
    // The shapes match in order. Direction is judged only on strokes whose direction is clear (Req 4.5).
    let unclear = false;
    for (let i = 0; i < m; i++) {
      const tr = t[i] as readonly Point[];
      const cls = classOf(meanDistance(tr, tRev[i] as readonly Point[]));
      if (cls === 'symmetric') continue;
      const f = at(fwd, i, i);
      if (f <= MATCH_MAX_DISTANCE) continue;
      if (cls === 'directional' && f >= MISMATCH_MIN_DISTANCE) return { status: 'mistake', code: 'stroke-order', stroke: i, detail: 'reversed' };
      unclear = true;
    }
    return unclear ? { status: 'uncertain', reason: 'direction-unclear' } : { status: 'correct' };
  }

  // A different number of strokes (Req 4.3.4): the count is the only fault when every drawn stroke is a Template stroke.
  const everyDrawnMatches = drawn.every((_, i) => Math.min(...t.map((__, j) => at(shape, i, j))) <= MATCH_MAX_DISTANCE);
  if (everyDrawnMatches) return { status: 'mistake', code: 'stroke-count', detail: n > m ? 'extra' : 'missing' };
  const joined = shapeDistance(raw.flat(), tRaw.flat());
  if (joined >= MISMATCH_MIN_DISTANCE) return { status: 'mistake', code: 'shape', detail: 'other' };
  return { status: 'uncertain', reason: 'unclear' };
}

/**
 * Template_Match for one Cell: compares the normalised strokes of the attempt with the Cell's Templates (the primary first, then the
 * alternatives, all normalised with `normaliseTemplate`) and returns `correct`, `uncertain` or one `mistake`. Pure.
 */
export function matchCell(drawn: NormalisedStrokes, templates: readonly Template[]): MatchOutcome {
  const raw = drawnPoints(drawn);
  if (raw.length === 0) return { status: 'uncertain', reason: 'empty' };
  if (raw.every((p) => pathLength(p) < STROKE_MIN_LENGTH)) return { status: 'uncertain', reason: 'too-small' };
  if (raw.length > ATTEMPT_MAX_STROKES) return { status: 'uncertain', reason: 'too-many' };
  const resampled = raw.map((p) => resample(p));
  return combineOutcomes(templates.map((tpl) => matchOne(raw, resampled, tpl)));
}

// The stroke guide model (G2): what the guide shows for a step, where it goes on a canvas, and how the demonstration plays.
// Pure and deterministic: no DOM, no clock, no random. Generic: it knows strokes, not letters. The drawing is `guideDraw.ts`, the controls are
// `guideView.ts`.
import { GUIDE_DEMO_GAP_MS, GUIDE_DEMO_MAX_STROKE_MS, GUIDE_DEMO_MIN_STROKE_MS, GUIDE_DEMO_MS_PER_UNIT, GUIDE_DOT_LENGTH, GUIDE_FILL } from '../constants';
import type { GuideMode, GuideStroke, StepGuide } from '../types/lesson';

export type GuidePoint = readonly [number, number];

/** The mode a support level shows. With no `guideModes` in the manifest every level shows the full guide; with one, a level it does not list shows nothing. */
export function guideModeFor(guideModes: Readonly<Record<string, GuideMode>> | undefined, supportLevel: string | undefined): GuideMode {
  if (guideModes === undefined) return 'full';
  if (supportLevel === undefined) return 'none';
  return Object.hasOwn(guideModes, supportLevel) ? (guideModes[supportLevel] as GuideMode) : 'none';
}

export interface ModeStyle {
  /** How the strokes' outline is drawn. */
  readonly outline: 'solid' | 'dotted' | 'none';
  /** A dot at the start of each stroke. */
  readonly starts: boolean;
  /** The stroke's number on its start dot ("1", "2"). */
  readonly numbers: boolean;
  /** An arrow on each stroke that points the way. */
  readonly arrows: boolean;
}

/** What each mode draws. Every mark carries its meaning in shape and number, not in colour. */
export function modeStyle(mode: GuideMode): ModeStyle {
  switch (mode) {
    case 'full':
      return { outline: 'solid', starts: true, numbers: true, arrows: true };
    case 'dotted':
      return { outline: 'dotted', starts: true, numbers: true, arrows: false };
    case 'none':
      return { outline: 'none', starts: false, numbers: false, arrows: false };
  }
}

export interface GuideStrokeModel {
  /** 1-based: the number on the start dot and in the caption list. */
  readonly number: number;
  readonly points: readonly GuidePoint[];
  readonly start: GuidePoint;
  readonly end: GuidePoint;
  /** Where the arrow sits (halfway along the stroke) and which way it points, in radians (0 = right, y grows downward). Null for a dot. */
  readonly arrow: { readonly at: GuidePoint; readonly angle: number } | null;
  readonly length: number;
  /** The author's caption, or a generated one ("Start at dot 1 and go down"). Never empty. */
  readonly caption: string;
}

export interface GuideModel {
  readonly strokes: readonly GuideStrokeModel[];
}

export const EMPTY_GUIDE: GuideModel = { strokes: [] };

/** Length of a polyline. */
export function pathLength(points: readonly GuidePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as GuidePoint;
    const b = points[i] as GuidePoint;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return total;
}

/** The point at `fraction` (0 to 1) of the way along the polyline by length, and the direction there in radians. */
export function pointAlong(points: readonly GuidePoint[], fraction: number): { readonly at: GuidePoint; readonly angle: number } {
  const first = points[0] as GuidePoint;
  const total = pathLength(points);
  const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  if (total === 0 || points.length < 2) return { at: first, angle: 0 };
  const target = total * f;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as GuidePoint;
    const b = points[i] as GuidePoint;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (walked + len >= target && len > 0) {
      const t = (target - walked) / len;
      return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    }
    walked += len;
  }
  const a = points[points.length - 2] as GuidePoint;
  const b = points[points.length - 1] as GuidePoint;
  return { at: b, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** The first part of the polyline, up to `progress` (0 to 1) of its length. */
export function partialPath(points: readonly GuidePoint[], progress: number): readonly GuidePoint[] {
  const first = points[0];
  if (first === undefined) return [];
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  if (p >= 1) return points;
  const total = pathLength(points);
  if (total === 0 || p === 0) return [first];
  const target = total * p;
  const out: GuidePoint[] = [first];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as GuidePoint;
    const b = points[i] as GuidePoint;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (walked + len >= target) {
      const t = len === 0 ? 0 : (target - walked) / len;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      return out;
    }
    out.push(b);
    walked += len;
  }
  return out;
}

const DIRECTION_WORDS = ['right', 'down and to the right', 'down', 'down and to the left', 'left', 'up and to the left', 'up', 'up and to the right'] as const;

/** The way from one point to another in plain words, as seen on the screen (y grows downward). The eight directions are 45 degrees wide. */
export function directionWords(from: GuidePoint, to: GuidePoint): string {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]); // -pi..pi, 0 = right, pi/2 = down
  const sector = Math.round(angle / (Math.PI / 4));
  return DIRECTION_WORDS[((sector % 8) + 8) % 8] as string;
}

function captionFor(stroke: GuideStroke, number: number, start: GuidePoint, end: GuidePoint, length: number): string {
  const says = stroke.says?.trim();
  if (says !== undefined && says.length > 0) return says;
  if (length < GUIDE_DOT_LENGTH) return `Make a small dot at dot ${number}`;
  return `Start at dot ${number} and go ${directionWords(start, end)}`;
}

/** The model of a step's guide. A step with no guide has no strokes. */
export function buildGuide(guide: StepGuide | undefined): GuideModel {
  if (guide === undefined) return EMPTY_GUIDE;
  const strokes = guide.strokes
    .filter((s) => s.points.length > 0)
    .map((s, i): GuideStrokeModel => {
      const points = s.points.map((p): GuidePoint => [p[0], p[1]]);
      const start = points[0] as GuidePoint;
      const end = points[points.length - 1] as GuidePoint;
      const length = pathLength(points);
      return {
        number: i + 1,
        points,
        start,
        end,
        arrow: length < GUIDE_DOT_LENGTH ? null : pointAlong(points, 0.5),
        length,
        caption: captionFor(s, i + 1, start, end, length),
      };
    });
  return { strokes };
}

export interface PlacedStroke {
  readonly number: number;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

/**
 * Where the guide goes on a canvas of `width` by `height` pixels: its longer side is GUIDE_FILL of the canvas's shorter side, and the
 * whole guide is centred. Returns the factor that was used, so a drawing can scale marks to match (capped at the largest finite number for a
 * guide whose extent is vanishingly small).
 */
export function layoutGuide(model: GuideModel, width: number, height: number): { readonly scale: number; readonly place: (p: GuidePoint) => { x: number; y: number } } {
  const pts = model.strokes.flatMap((s) => s.points);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = pts.length === 0 ? 0 : Math.max(...xs) - minX;
  const h = pts.length === 0 ? 0 : Math.max(...ys) - minY;
  const longer = Math.max(w, h);
  const side = Math.min(width, height) * GUIDE_FILL;
  // Divide by the longer side before multiplying by the canvas side: `side / longer` overflows to Infinity for a vanishing extent (a denormal
  // such as 5e-324), and Infinity times 0 is NaN. A share of the longer side is always in 0..1, so this stays finite for every guide.
  const share = (v: number): number => (longer > 0 ? v / longer : 0);
  const offX = (width - share(w) * side) / 2;
  const offY = (height - share(h) * side) / 2;
  const raw = longer > 0 ? side / longer : side;
  const scale = Number.isFinite(raw) ? raw : Number.MAX_VALUE;
  return { scale, place: (p) => ({ x: offX + share(p[0] - minX) * side, y: offY + share(p[1] - minY) * side }) };
}

// ---- The demonstration ----------------------------------------------------------------------------------------------------------------

export interface DemoSegment {
  /** 0-based index of the stroke in the model. */
  readonly stroke: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly caption: string;
}

export interface DemoTimeline {
  readonly segments: readonly DemoSegment[];
  readonly totalMs: number;
}

/** How long one stroke takes to demonstrate: proportional to its length, kept within a minimum and a maximum. */
export function strokeDuration(length: number): number {
  const ms = length * GUIDE_DEMO_MS_PER_UNIT;
  return Math.min(GUIDE_DEMO_MAX_STROKE_MS, Math.max(GUIDE_DEMO_MIN_STROKE_MS, Number.isFinite(ms) ? ms : GUIDE_DEMO_MIN_STROKE_MS));
}

/** The strokes one after another, in order, each with a pause after it. */
export function demoTimeline(model: GuideModel): DemoTimeline {
  let t = 0;
  const segments = model.strokes.map((s, i): DemoSegment => {
    const startMs = t;
    t += strokeDuration(s.length);
    const seg = { stroke: i, startMs, endMs: t, caption: s.caption };
    t += GUIDE_DEMO_GAP_MS;
    return seg;
  });
  // The end of the last stroke, exactly (not the running total less the last pause, which can differ in the last digit).
  return { segments, totalMs: segments.length === 0 ? 0 : (segments[segments.length - 1] as DemoSegment).endMs };
}

export interface DemoFrame {
  /** The stroke being drawn now, or null in a pause and after the end. */
  readonly stroke: number | null;
  /** 0 to 1 along the stroke being drawn. */
  readonly progress: number;
  /** How many strokes are fully drawn. */
  readonly finished: number;
  /** The caption to show now: the stroke being drawn, or the one just finished; null before the start. */
  readonly caption: string | null;
  readonly done: boolean;
}

/** The state of the demonstration `elapsedMs` after it started. A pure function of the time. */
export function demoAt(timeline: DemoTimeline, elapsedMs: number): DemoFrame {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const segs = timeline.segments;
  if (segs.length === 0) return { stroke: null, progress: 0, finished: 0, caption: null, done: true };
  if (t >= timeline.totalMs) return { stroke: null, progress: 1, finished: segs.length, caption: (segs[segs.length - 1] as DemoSegment).caption, done: true };
  let finished = 0;
  let caption: string | null = null;
  for (const seg of segs) {
    if (t < seg.startMs) break;
    caption = seg.caption;
    if (t < seg.endMs) return { stroke: seg.stroke, progress: (t - seg.startMs) / (seg.endMs - seg.startMs), finished, caption, done: false };
    finished += 1;
  }
  return { stroke: null, progress: 0, finished, caption, done: false };
}

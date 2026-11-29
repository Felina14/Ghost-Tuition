// Drawing the stroke guide (G2). `guideScene` turns the model into a list of drawing operations (pure, so it is tested without a canvas);
// `paintScene` runs them on anything shaped like a 2D canvas context (`CanvasLike`). Nothing is ever read back from the canvas.
import { GLOW_BLUR_PX } from '../constants';
import type { GuideMode } from '../types/lesson';
import { layoutGuide, modeStyle, partialPath, type DemoFrame, type GuideModel, type GuidePoint } from './guide';

/** The part of a 2D canvas context the guide uses. A real `CanvasRenderingContext2D` fits; tests use a recording fake. */
export interface CanvasLike {
  clearRect(x: number, y: number, w: number, h: number): void;
  save(): void;
  restore(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  stroke(): void;
  fill(): void;
  fillText(text: string, x: number, y: number): void;
  setLineDash(segments: number[]): void;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
}

/** Colours and the font, read from the shared tokens (`--bones-bone`, `--bones-surface`, `--bones-glow`, `--bones-font-display`). Never literals in a component. */
export interface GuideColors {
  /** The guide's lines, dots and arrows. */
  readonly line: string;
  /** The number inside a start dot: dark on the light dot. */
  readonly number: string;
  readonly glow: string;
  readonly font: string;
}

type Px = { readonly x: number; readonly y: number };

export type GuideOp =
  | { readonly kind: 'line'; readonly points: readonly Px[]; readonly width: number; readonly dash: readonly number[] }
  | { readonly kind: 'dot'; readonly at: Px; readonly radius: number }
  | { readonly kind: 'arrow'; readonly at: Px; readonly angle: number; readonly size: number }
  | { readonly kind: 'number'; readonly text: string; readonly at: Px; readonly size: number };

/** Sizes of the marks, as fractions of the canvas width, with a floor in pixels so they stay readable on a small phone. */
const LINE_FRAC = 0.01;
const LINE_MIN = 3;
const DOT_FRAC = 0.028;
const DOT_MIN = 11;
const ARROW_FRAC = 0.03;
const ARROW_MIN = 12;

const px = (frac: number, min: number, width: number): number => Math.max(min, width * frac);

/**
 * The marks for a guide on a canvas of `width` by `height`.
 * - With no `demo`: what `mode` shows (the whole guide, a dotted outline with start points, or nothing).
 * - With a `demo` frame: the strokes drawn so far as solid lines, the stroke being drawn part way, a numbered start dot for every stroke
 *   begun, and an arrow for every stroke finished. The mode does not matter: the demonstration is always shown in full.
 * A `sequence` draws every stroke whole with its number and arrow, all at once: the static form of the demonstration for reduced motion.
 */
export function guideScene(model: GuideModel, mode: GuideMode, width: number, height: number, demo: DemoFrame | null = null, sequence = false): GuideOp[] {
  if (model.strokes.length === 0) return [];
  const { place } = layoutGuide(model, width, height);
  const placed = (pts: readonly GuidePoint[]): Px[] => pts.map(place);
  const lineW = px(LINE_FRAC, LINE_MIN, width);
  const dotR = px(DOT_FRAC, DOT_MIN, width);
  const arrowS = px(ARROW_FRAC, ARROW_MIN, width);
  const ops: GuideOp[] = [];
  const style = sequence || demo ? modeStyle('full') : modeStyle(mode);
  const dash: readonly number[] = style.outline === 'dotted' ? [lineW * 1.5, lineW * 2.5] : [];

  model.strokes.forEach((s, i) => {
    let visible = true;
    let points: readonly GuidePoint[] = s.points;
    let finished = true;
    if (demo && !sequence) {
      if (i < demo.finished) visible = true;
      else if (demo.stroke === i) {
        points = partialPath(s.points, demo.progress);
        finished = false;
      } else visible = false;
    }
    if (!visible) return;
    if (style.outline !== 'none') ops.push({ kind: 'line', points: placed(points), width: lineW, dash });
    if (style.arrows && finished && s.arrow) ops.push({ kind: 'arrow', at: place(s.arrow.at), angle: s.arrow.angle, size: arrowS });
    if (style.starts) ops.push({ kind: 'dot', at: place(s.start), radius: dotR });
    if (style.numbers) ops.push({ kind: 'number', text: String(s.number), at: place(s.start), size: dotR * 1.4 });
  });
  return ops;
}

/** Runs the marks on a canvas. The glow is small (at most GLOW_BLUR_PX), and the canvas is cleared first. */
export function paintScene(ctx: CanvasLike, ops: readonly GuideOp[], colors: GuideColors, width: number, height: number): void {
  ctx.clearRect(0, 0, width, height);
  for (const op of ops) {
    ctx.save();
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = Math.min(GLOW_BLUR_PX, 8);
    ctx.strokeStyle = colors.line;
    ctx.fillStyle = colors.line;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    switch (op.kind) {
      case 'line': {
        const first = op.points[0];
        if (first === undefined) break;
        ctx.lineWidth = op.width;
        ctx.setLineDash([...op.dash]);
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        for (const p of op.points.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.stroke();
        break;
      }
      case 'dot':
        ctx.beginPath();
        ctx.arc(op.at.x, op.at.y, op.radius, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'arrow': {
        // A solid triangle pointing along `angle`, centred on `at`.
        const tip = { x: op.at.x + Math.cos(op.angle) * op.size, y: op.at.y + Math.sin(op.angle) * op.size };
        const back = (a: number): Px => ({ x: op.at.x + Math.cos(op.angle + a) * op.size, y: op.at.y + Math.sin(op.angle + a) * op.size });
        const l = back((Math.PI * 5) / 6);
        const r = back(-(Math.PI * 5) / 6);
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(l.x, l.y);
        ctx.lineTo(r.x, r.y);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'number':
        ctx.shadowBlur = 0;
        ctx.fillStyle = colors.number;
        ctx.font = `700 ${Math.round(op.size)}px ${colors.font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(op.text, op.at.x, op.at.y);
        break;
    }
    ctx.restore();
  }
}

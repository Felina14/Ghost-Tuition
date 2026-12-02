// Drawing the counter board in the Look bar style (screens-look, design "Drawing"): wooden frame, darker board, thin brass lines for the columns,
// a thick bone-white beam with a dot on the ones column, lozenge counters in an amber-to-pumpkin gradient. 2D canvas, behind a small interface so
// tests use a fake context. This file only draws; it decides nothing (correctness.md).
import { GLOW_BLUR_PX, LOOK_OFF_ALPHA, LOOK_ROD_PX } from '../constants';
import { lookGeometry, type CounterBox, type LookGeometry } from './look';
import { lozengePath } from './lozenge';
import { modeStyle } from './mode';
import { parseHex, restShade, shade, toHex, type Rgb } from './shade';
import type { BoardMode, BoardState } from './types';

/** The part of a 2D canvas context the board uses. A real `CanvasRenderingContext2D` fits. */
export interface Draw2D {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  shadowBlur: number;
  shadowColor: string;
  globalAlpha: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  save(): void;
  restore(): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void;
  closePath(): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  setLineDash(d: number[]): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(offset: number, color: string): void };
}

/** The colours of the board, as `#rrggbb` text (the counter colours must be hex so the resting shade can be computed). */
export interface LookColors {
  readonly woodLight: string;
  readonly woodDark: string;
  readonly boardDark: string;
  readonly brass: string;
  readonly bone: string;
  readonly amber: string;
  readonly pumpkin: string;
  readonly highlight: string;
  readonly mint: string;
  readonly danger: string;
  readonly focus: string;
  readonly shadow: string;
}

/** The same values as tokens.css. Used when a custom property cannot be read (a test checks they match). */
export const DEFAULT_LOOK_COLORS: LookColors = {
  woodLight: '#8a5a34',
  woodDark: '#4e2f1a',
  boardDark: '#1a110c',
  brass: '#c9a14a',
  bone: '#f4efe4',
  amber: '#ffa94d',
  pumpkin: '#ff7a1a',
  highlight: '#ffe2b8',
  mint: '#5eead4',
  danger: '#ff8a9b',
  focus: '#ffd166',
  shadow: 'rgba(0, 0, 0, 0.6)',
};

/** Reads the board colours from custom properties, falling back to the defaults. */
export function readLookColors(style: { getPropertyValue(name: string): string }): LookColors {
  const v = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  const d = DEFAULT_LOOK_COLORS;
  return {
    woodLight: v('--bones-wood-light', d.woodLight), woodDark: v('--bones-wood-dark', d.woodDark), boardDark: v('--bones-board-dark', d.boardDark), brass: v('--bones-brass', d.brass),
    bone: v('--bones-bone', d.bone), amber: v('--bones-accent-warm', d.amber), pumpkin: v('--bones-pumpkin', d.pumpkin), highlight: v('--bones-counter-hi', d.highlight),
    mint: v('--bones-accent', d.mint), danger: v('--bones-danger', d.danger), focus: v('--bones-focus-color', d.focus), shadow: d.shadow,
  };
}

export interface DrawOptions {
  readonly mode: BoardMode;
  readonly colors: LookColors;
  /** A correct answer: the glow of the active counters turns mint. */
  readonly celebrate?: boolean;
  /** The column a mistake names, or null. Gets an outline and the label text. */
  readonly mistakeColumn?: number | null;
  /** The label text of a mistake column. */
  readonly mistakeLabel?: string;
  /** Pixel offset added to a column's x (the one-shake of a wrong column). Zero when motion is off. */
  readonly shakeColumn?: number | null;
  readonly shakeDx?: number;
}

/** A vertical gradient from `a` to `b`, or the plain colour `a` when the context gives no gradient (a minimal or stubbed context). */
function vertical(ctx: Draw2D, y0: number, y1: number, a: string, b: string): unknown {
  const g = ctx.createLinearGradient(0, y0, 0, y1) as { addColorStop(o: number, c: string): void } | undefined;
  if (!g) return a;
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

const rgbOf = (hex: string, fallback: Rgb): Rgb => parseHex(hex) ?? fallback;

function roundRectPath(ctx: Draw2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.lineTo(x + w - k, y);
  ctx.arcTo(x + w, y, x + w, y + k, k);
  ctx.lineTo(x + w, y + h - k);
  ctx.arcTo(x + w, y + h, x + w - k, y + h, k);
  ctx.lineTo(x + k, y + h);
  ctx.arcTo(x, y + h, x, y + h - k, k);
  ctx.lineTo(x, y + k);
  ctx.arcTo(x, y, x + k, y, k);
  ctx.closePath();
}

function drawCounter(ctx: Draw2D, b: CounterBox, o: DrawOptions, alpha: number, filled: boolean, dx: number): void {
  const { x, y, w, h } = b.rect;
  const active = b.active;
  const amber = rgbOf(o.colors.amber, [255, 169, 77]);
  const pumpkin = rgbOf(o.colors.pumpkin, [255, 122, 26]);
  const top = active ? amber : restShade(amber); // a resting counter is the same colour at about 55% brightness, never grey
  const bottom = active ? pumpkin : restShade(pumpkin);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  const pts = lozengePath(w, h);
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(x + dx + p.x, y + p.y) : ctx.lineTo(x + dx + p.x, y + p.y)));
  ctx.closePath();
  if (active) {
    ctx.shadowBlur = GLOW_BLUR_PX; // a soft glow, at most 12 px (theme.md)
    ctx.shadowColor = o.celebrate === true ? o.colors.mint : o.colors.amber;
  }
  if (filled) {
    ctx.fillStyle = vertical(ctx, y, y + h, toHex(top), toHex(bottom));
    ctx.fill();
    ctx.shadowBlur = 0;
    // The highlight: a small light ellipse on the upper half, dimmer when resting.
    ctx.globalAlpha = alpha * (active ? 0.55 : 0.3);
    ctx.fillStyle = o.colors.highlight;
    ctx.beginPath();
    ctx.ellipse(x + dx + w / 2, y + h * 0.3, w * 0.28, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = toHex(top);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws the whole board into `ctx` for `frame`-sized geometry `g`. `invisible` mode draws nothing. */
export function drawBoard(ctx: Draw2D, g: LookGeometry, board: BoardState, o: DrawOptions): void {
  const out = g.outer;
  ctx.clearRect(out.x - 20, out.y - 20, out.w + 40, out.h + 40);
  const style = modeStyle(o.mode);
  if (!style.drawn) return;
  ctx.save();
  ctx.globalAlpha = style.strength;
  // The wooden frame: a warm brown gradient, rounded corners.
  roundRectPath(ctx, out.x, out.y, out.w, out.h, g.radius);
  ctx.fillStyle = vertical(ctx, out.y, out.y + out.h, o.colors.woodLight, o.colors.woodDark);
  ctx.fill();
  // The darker board inside, with a soft inner shadow made by stroking the inner edge inside a clip.
  const innerR = Math.max(0, g.radius - (g.inner.x - out.x));
  roundRectPath(ctx, g.inner.x, g.inner.y, g.inner.w, g.inner.h, innerR);
  ctx.fillStyle = o.colors.boardDark;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.shadowColor = o.colors.shadow;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = o.colors.shadow;
  ctx.lineWidth = Math.max(2, 8 * g.scale);
  roundRectPath(ctx, g.inner.x, g.inner.y, g.inner.w, g.inner.h, innerR);
  ctx.stroke();
  ctx.restore();
  // Columns: thin brass lines.
  ctx.strokeStyle = o.colors.brass;
  ctx.lineWidth = Math.max(1, LOOK_ROD_PX * g.scale);
  for (const l of g.lines) {
    ctx.beginPath();
    ctx.moveTo(l.x, l.y0);
    ctx.lineTo(l.x, l.y1);
    ctx.stroke();
  }
  // The beam: a thick bone-white bar, with a small darker dot on the ones column.
  ctx.fillStyle = o.colors.bone;
  ctx.fillRect(g.beam.x, g.beam.y, g.beam.w, g.beam.h);
  ctx.fillStyle = toHex(shade(rgbOf(o.colors.bone, [244, 239, 228]), 0.85));
  ctx.beginPath();
  ctx.arc(g.beamDot.x, g.beamDot.y, g.beamDot.r, 0, Math.PI * 2);
  ctx.fill();
  // Counters. A column that is not in use is dimmer (never grey: only its alpha drops).
  for (const b of g.counters) {
    const inUse = b.column < board.inUse;
    const dx = o.shakeColumn === b.column ? (o.shakeDx ?? 0) : 0;
    drawCounter(ctx, b, o, inUse ? 1 : LOOK_OFF_ALPHA, style.filled, dx);
  }
  // Outlines: selected (solid), just moved (dashed), mistake (dotted, with the label). Each differs by dash and the text list says the same.
  const marks: readonly (readonly [number | null | undefined, string, number[]])[] = [
    [board.selected, o.colors.focus, []],
    [board.highlight, o.colors.mint, [8, 5]],
    [o.mistakeColumn, o.colors.danger, [3, 4]],
  ];
  const n = board.columns.length;
  const pitch = n > 0 ? g.inner.w / n : g.inner.w;
  for (const [c, color, dash] of marks) {
    if (c === null || c === undefined || c < 0 || c >= n) continue;
    const line = g.lines.find((l) => l.column === c);
    if (!line) continue;
    const dx = o.shakeColumn === c ? (o.shakeDx ?? 0) : 0;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash(dash);
    roundRectPath(ctx, line.x + dx - pitch / 2 + 3, g.inner.y + 3, pitch - 6, g.inner.h - 6, 10 * g.scale);
    ctx.stroke();
    ctx.restore();
    if (c === o.mistakeColumn && o.mistakeLabel) {
      ctx.save();
      ctx.font = `700 ${Math.max(12, Math.round(16 * g.scale))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = o.colors.boardDark;
      roundRectPath(ctx, line.x + dx - 52 * g.scale, g.inner.y + 10 * g.scale, 104 * g.scale, 26 * g.scale, 13 * g.scale);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(o.mistakeLabel, line.x + dx, g.inner.y + 23 * g.scale);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Builds the geometry and draws: the one call the board view makes. */
export function paintBoard(ctx: Draw2D, frame: { x: number; y: number; w: number; h: number }, board: BoardState, o: DrawOptions): LookGeometry {
  const g = lookGeometry(frame, board);
  drawBoard(ctx, g, board, o);
  return g;
}

// The demonstration on the board itself (screens-look Req 2.13): a translucent bone hand over the counter that moves in each step. It draws on its own
// canvas over the board, never takes the pointer, and never writes a board: what the checker sees is never touched (theme.md, correctness.md).
import { LOOK_HAND_ALPHA } from '../board/constants';
import { isActive, lookGeometry, type CounterBox } from '../board/look';
import type { BoardState } from '../board/types';
import type { Rect } from '../../../skeleton/index';
import { h } from '../../../skeleton/index';

/** Which counter a step moves, where it was and where it goes (px in the frame). Null when no counter changes place. */
export interface HandTarget {
  readonly column: number;
  readonly counter: 'upper' | 'lower';
  readonly index: number;
  readonly from: Rect;
  readonly to: Rect;
}

/**
 * The counter that moves from `prev` to `next`: of the counters whose place changed, the one nearest the beam in the highlighted column (the App's
 * `highlight` names it), else in the first column that changed. Pure.
 */
export function handTarget(frame: Rect, prev: BoardState | null, next: BoardState): HandTarget | null {
  if (prev === null || prev.columns.length !== next.columns.length) return null;
  const a = lookGeometry(frame, prev);
  const b = lookGeometry(frame, next);
  const moved: { from: CounterBox; to: CounterBox }[] = [];
  b.counters.forEach((to, i) => {
    const from = a.counters[i];
    if (from && from.column === to.column && from.counter === to.counter && from.index === to.index && from.rect.y !== to.rect.y) moved.push({ from, to });
  });
  if (moved.length === 0) return null;
  const inHighlight = next.highlight === null ? [] : moved.filter((m) => m.to.column === next.highlight);
  const pool = inHighlight.length > 0 ? inHighlight : moved.filter((m) => m.to.column === (moved[0] as { to: CounterBox }).to.column);
  // The counter nearest the beam is the one the finger pushes (it moves the others with it).
  const nearest = [...pool].sort((x, y) => x.to.index - y.to.index)[0] as { from: CounterBox; to: CounterBox };
  return { column: nearest.to.column, counter: nearest.to.counter, index: nearest.to.index, from: nearest.from.rect, to: nearest.to.rect };
}

/** True when the target counter goes to the beam (pushed by the thumb from below, or the index finger from above), false when it leaves it. */
export function towardBeam(next: BoardState, t: HandTarget): boolean {
  const col = next.columns[t.column];
  return col !== undefined && isActive(col, t.counter, t.index);
}

/** The part of a 2D context the hand uses. */
export interface HandDraw2D {
  globalAlpha: number;
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  save(): void;
  restore(): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void;
  fill(): void;
  stroke(): void;
}

/** Draws a friendly rounded bone hand with its fingertip at (x, y): a palm and four bony fingers, the pointing one longest. `fromBelow` turns it upward. */
export function drawHand(ctx: HandDraw2D, x: number, y: number, scale: number, color: string, fromBelow: boolean): void {
  const dir = fromBelow ? 1 : -1; // the palm sits below the fingertip when the hand pushes up
  ctx.save();
  ctx.globalAlpha = LOOK_HAND_ALPHA;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = 9 * scale;
  // The pointing finger, from the palm to the tip.
  ctx.beginPath();
  ctx.moveTo(x, y + dir * 34 * scale);
  ctx.lineTo(x, y + dir * 4 * scale);
  ctx.stroke();
  // Three shorter fingers, curled beside it.
  for (const k of [1, 2, 3]) {
    ctx.beginPath();
    ctx.moveTo(x + k * 10 * scale, y + dir * 44 * scale);
    ctx.lineTo(x + k * 10 * scale, y + dir * (26 + 2 * k) * scale);
    ctx.stroke();
  }
  // The palm.
  ctx.beginPath();
  ctx.ellipse(x + 14 * scale, y + dir * 58 * scale, 24 * scale, 18 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface HandOverlay {
  /** The canvas, `aria-hidden`, `pointer-events: none`. Put it over the board, the same size. */
  readonly element: HTMLCanvasElement;
  resize(w: number, h: number, dpr: number): void;
  /** Shows the hand at `progress` (0 to 1) of its way from the counter's old place to its new one; at once when `still`. `null` hides it. */
  show(target: HandTarget | null, progress: number, still: boolean, fromBelow: boolean, scale: number): void;
  destroy(): void;
}

export function createHandOverlay(doc: Document, opts: { readonly getContext?: (c: HTMLCanvasElement) => HandDraw2D | null; readonly color: () => string }): HandOverlay {
  const element = h(doc, 'canvas', 'bones-hand-overlay') as HTMLCanvasElement;
  element.setAttribute('aria-hidden', 'true');
  element.style.pointerEvents = 'none';
  let ctx: HandDraw2D | null | undefined;
  let size = { w: 0, h: 0, k: 1 };
  const context = (): HandDraw2D | null => {
    if (ctx === undefined) ctx = opts.getContext ? opts.getContext(element) : (element.getContext('2d') as unknown as HandDraw2D | null);
    return ctx ?? null;
  };
  return {
    element,
    resize(w, hh, dpr) {
      const k = Math.min(2, Math.max(1, dpr));
      size = { w, h: hh, k };
      element.width = Math.max(1, Math.round(w * k));
      element.height = Math.max(1, Math.round(hh * k));
      element.style.width = `${w}px`;
      element.style.height = `${hh}px`;
    },
    show(target, progress, still, fromBelow, scale) {
      const c = context();
      element.dataset['target'] = target === null ? '' : `${target.column}:${target.counter}:${target.index}`;
      if (c === null) return;
      c.setTransform(size.k, 0, 0, size.k, 0, 0);
      c.clearRect(0, 0, size.w, size.h);
      if (target === null) return;
      const p = still ? 1 : Math.max(0, Math.min(1, progress));
      const fromY = fromBelow ? target.from.y + target.from.h : target.from.y;
      const toY = fromBelow ? target.to.y + target.to.h : target.to.y;
      const x = target.to.x + target.to.w / 2;
      drawHand(c, x, fromY + (toY - fromY) * p, scale, opts.color(), fromBelow);
    },
    destroy: () => element.remove(),
  };
}

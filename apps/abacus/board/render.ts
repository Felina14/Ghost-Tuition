// Drawing the counter board (task 15.5). An SVG for the shapes and a real text list for the labels and numbers, so nothing is told by colour
// alone. All colours, glow and spacing come from the shared tokens in components.css. Nothing moves except under `MovePlayer`, which is
// static under Reduced_Motion.
import { LOOK_BEAD_SLIDE_MS, LOOK_SHAKE_MS, LOOK_SHAKE_PX, LOOK_DPR_MAX, BOARD_BEAM_Y, BOARD_COUNTER_H, BOARD_COUNTER_HEIGHT_SHARE as COUNTER_HEIGHT_SHARE, BOARD_COUNTER_WIDTH_SHARE as COUNTER_WIDTH_SHARE } from './constants';
import { h, svgEl } from '../../../skeleton/index';
import { DEFAULT_LOOK_COLORS, drawBoard, readLookColors, type Draw2D, type LookColors } from './draw';
import { beadSlide } from './slide';
import type { LookGeometry } from './look';
import { lookGeometry, pointToBoard } from './look';
import { columnCenterX, columnWidth, counterPositions, counterShift } from './layout';
import { modeStyle } from './mode';
import type { BoardColumn, BoardMode, BoardState, CounterPos } from './types';

export interface BoardInput {
  readonly board: BoardState;
  readonly mode: BoardMode;
  /** The text that describes the board, for assistive technology. Becomes the accessible name. */
  readonly liveText: string;
  /**
   * Optional. The column a mistake names (see `mistakeColumnFor`), or null. It gets a `--danger` outline with its own dash, and the label "Check here" in the
   * labels and the accessible name, so the mistake is never told by colour alone. Output only: the board never decides anything.
   */
  readonly mistakeColumn?: number | null;
  /** Look view only: a correct answer, so the glow of the counters at the beam turns mint. */
  readonly celebrate?: boolean;
  /** Look view only: the column that shakes, and by how many px right now (the caller times the shake; zero when motion is off). */
  readonly shakeColumn?: number | null;
  readonly shakeDx?: number;
}

export interface BoardViewOptions {
  /** The Look bar view: one 2D canvas drawn by `drawBoard` (wooden frame, lozenge counters) instead of the plain SVG. Off by default. */
  readonly look?: boolean;
  /** Gets the 2D context of the look canvas. Default: `canvas.getContext('2d')`. Tests pass a fake. Called when the canvas is first sized. */
  readonly getContext?: (canvas: HTMLCanvasElement) => Draw2D | null;
  /** The colours of the look view. Default: read from the page's custom properties. */
  readonly colors?: LookColors;
  /**
   * Look view only: frames and a clock for the slide of a moved counter (`LOOK_BEAD_SLIDE_MS`) and the shake of a wrong column (`LOOK_SHAKE_MS`). Without
   * them every change shows at once. `motionOk` false (reduced motion, or Motion off) also shows every change at once, with no shake.
   */
  readonly frames?: { request(cb: () => void): number; cancel(id: number): void };
  readonly now?: () => number;
  readonly motionOk?: () => boolean;
}

/** The text label of a column a mistake names. Shown in the labels and said in the accessible name. */
export const BOARD_MISTAKE_FLAG = 'Check here';

/**
 * The column a mistake names: the one whose label is exactly the mistake's `bodyPart`. Null when no column has that label, so a mistake about something else
 * (a finger, the whole board) marks no column.
 */
export function mistakeColumnFor(board: BoardState, bodyPart: string | null): number | null {
  if (bodyPart === null) return null;
  const at = board.columns.findIndex((c) => c.label === bodyPart);
  return at < 0 ? null : at;
}

export interface BoardView {
  readonly element: HTMLElement;
  /** The square box the touch surface is placed in, over the drawing, so touch points and the drawing share one coordinate system. */
  readonly stack: HTMLElement;
  update(input: BoardInput): void;
  /** Look view only: sizes the canvas to `w` by `h` CSS px at `dpr` device pixels per px (capped at `LOOK_DPR_MAX`) and draws again. No effect on the plain view. */
  resize(w: number, h: number, dpr?: number): void;
  /** Look view only: a point in CSS px on the canvas as board units (what `counterAt` reads), or null on the plain view or before the first `resize`. */
  toBoard(x: number, y: number): { readonly x: number; readonly y: number } | null;
  /** Look view only: shakes this column once (`LOOK_SHAKE_MS`). Nothing happens when motion is not allowed. While it shakes the figure has `data-shake`. */
  shake(column: number): void;
  /** The canvas of the look view, or null on the plain view. */
  readonly canvas: HTMLCanvasElement | null;
  /** Draws counters at these positions instead of their own (a move being shown), or at their own when null. */
  drawFrames(frames: readonly CounterPos[] | null): void;
  setCaption(text: string): void;
  destroy(): void;
}

/** What assistive technology is told: the live text, and which column is selected. */
export function boardName(board: BoardState, liveText: string, mistakeColumn: number | null = null): string {
  const sel = board.selected === null ? undefined : board.columns[board.selected];
  const wrong = mistakeColumn === null ? undefined : board.columns[mistakeColumn];
  return [liveText, sel ? `Selected: ${sel.label}.` : '', wrong ? `${BOARD_MISTAKE_FLAG}: ${wrong.label}.` : ''].filter((s) => s !== '').join(' ');
}

const RAIL_TOP = 0.02;
const RAIL_BOTTOM = 0.98;

export function renderBoard(doc: Document, opts: BoardViewOptions = {}): BoardView {
  const root = h(doc, 'figure', 'bones-board');
  const stack = h(doc, 'div', 'bones-board-stack');
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 1 1', class: 'bones-board-svg', role: 'img' });
  const canvas = opts.look === true ? doc.createElement('canvas') : null;
  if (canvas) {
    canvas.className = 'bones-board-canvas';
    canvas.setAttribute('role', 'img');
    stack.classList.add('bones-board-stack--look');
    stack.append(canvas);
  } else stack.append(svg);
  const labels = h(doc, 'ul', 'bones-board-labels');
  labels.setAttribute('aria-hidden', 'true'); // the same words are in the accessible name of the drawing
  const caption = h(doc, 'figcaption', 'bones-board-caption');
  root.append(stack, labels, caption);
  let current: BoardInput | null = null;
  let frames: readonly CounterPos[] | null = null;
  let size: { w: number; h: number; k: number } | null = null;
  let ctx: Draw2D | null = null;
  let ctxTried = false;

  // The slide of moved counters and the shake of a wrong column (look view). Keyed by column, kind and place, so a counter keeps its identity.
  const keyOf = (c: { column: number; counter: string; index: number }): string => `${c.column}:${c.counter}:${c.index}`;
  let shownY = new Map<string, number>(); // where each counter is drawn now
  let lastY = new Map<string, number>(); // where each counter belongs, as of the last board given
  let lastSize = '';
  let slide: { from: Map<string, number>; t0: number } | null = null;
  let shakeAnim: { column: number; t0: number } | null = null;
  let frameId: number | null = null;
  const now = (): number => opts.now?.() ?? 0;
  const animating = (): boolean => slide !== null || shakeAnim !== null;
  const schedule = (): void => {
    if (frameId !== null || !opts.frames || !animating()) return;
    frameId = opts.frames.request(() => {
      frameId = null;
      draw();
    });
  };

  const paintLook = (input: BoardInput, mistake: number | null): void => {
    if (!canvas || size === null || size.w <= 0 || size.h <= 0) return;
    if (!ctxTried) {
      ctxTried = true;
      ctx = opts.getContext ? opts.getContext(canvas) : (canvas.getContext('2d') as Draw2D | null);
    }
    if (ctx === null) return; // no 2D context: nothing is drawn, the accessible name and the text labels still say everything
    const view = doc.defaultView;
    const colors = opts.colors ?? (view?.getComputedStyle ? readLookColors(view.getComputedStyle(doc.documentElement)) : DEFAULT_LOOK_COLORS);
    ctx.setTransform(size.k, 0, 0, size.k, 0, 0);
    const target = lookGeometry({ x: 0, y: 0, w: size.w, h: size.h }, input.board);
    const t = now();
    const moving = opts.motionOk?.() !== false && opts.frames !== undefined;
    // A counter whose place changed starts a slide from where it is drawn now. The target is always the board as given: the slide only draws.
    // Only a change of the board slides. A new size (the window was resized) moves everything at once: nothing is in mid-slide at the new size.
    const sizeKey = `${size.w}x${size.h}`;
    const resized = sizeKey !== lastSize;
    lastSize = sizeKey;
    if (resized) slide = null;
    const changed = !resized && target.counters.some((c) => lastY.has(keyOf(c)) && lastY.get(keyOf(c)) !== c.rect.y);
    lastY = new Map(target.counters.map((c) => [keyOf(c), c.rect.y]));
    if (changed && moving) slide = { from: new Map(shownY), t0: t };
    if (!moving) slide = null;
    let drawn: LookGeometry = target;
    if (slide !== null) {
      const s = slide;
      const elapsed = t - s.t0;
      drawn = { ...target, counters: target.counters.map((c) => ({ ...c, rect: { ...c.rect, y: beadSlide(s.from.get(keyOf(c)) ?? c.rect.y, c.rect.y, elapsed) } })) };
      if (elapsed >= LOOK_BEAD_SLIDE_MS) slide = null;
    }
    shownY = new Map(drawn.counters.map((c) => [keyOf(c), c.rect.y]));
    let shakeColumn = input.shakeColumn ?? null;
    let shakeDx = input.shakeDx ?? 0;
    if (shakeAnim !== null) {
      const e = t - shakeAnim.t0;
      if (e >= LOOK_SHAKE_MS || !moving) shakeAnim = null;
      else {
        // One shake: a single sideways swing that dies away (well under three a second, theme.md).
        shakeColumn = shakeAnim.column;
        shakeDx = LOOK_SHAKE_PX * target.scale * Math.sin((2 * Math.PI * e) / LOOK_SHAKE_MS) * (1 - e / LOOK_SHAKE_MS);
      }
    }
    if (shakeAnim === null) delete root.dataset['shake'];
    if (slide !== null) root.dataset['moving'] = 'true';
    else delete root.dataset['moving'];
    drawBoard(ctx, drawn, input.board, {
      mode: input.mode, colors, mistakeColumn: mistake, mistakeLabel: BOARD_MISTAKE_FLAG,
      ...(input.celebrate !== undefined ? { celebrate: input.celebrate } : {}),
      shakeColumn, shakeDx,
    });
    schedule();
  };

  const draw = (): void => {
    if (current === null) return;
    const { board, mode, liveText } = current;
    const mistake = current.mistakeColumn !== undefined && current.mistakeColumn !== null && current.mistakeColumn >= 0 && current.mistakeColumn < board.columns.length ? current.mistakeColumn : null;
    const style = modeStyle(mode);
    root.className = `bones-board bones-board--${mode}${canvas ? ' bones-board--look' : ''}`;
    root.dataset['mode'] = mode;
    // A correct answer: the counters at the beam glow mint (drawn on the canvas). Said here too, for tests and styles.
    if (canvas && current.celebrate === true) root.dataset['celebrate'] = 'true';
    else delete root.dataset['celebrate'];
    (canvas ?? svg).setAttribute('aria-label', boardName(board, liveText, mistake));
    svg.replaceChildren();
    labels.replaceChildren();
    if (canvas) {
      // The labels sit under the board's own columns, wherever they are in the frame.
      if (size !== null && size.w > 0 && size.h > 0) {
        const g = lookGeometry({ x: 0, y: 0, w: size.w, h: size.h }, board);
        labels.style.marginLeft = `${Math.round(g.group.x)}px`;
        labels.style.width = `${Math.round(g.group.w)}px`;
      }
      paintLook(current, mistake);
    }
    if (!style.drawn) return;
    const n = board.columns.length;
    const w = columnWidth(n);
    if (!canvas) {
      const shapes = svgEl(doc, 'g', { class: 'bones-board-shapes' });
      svg.append(shapes);
      board.columns.forEach((_col, c) => {
        const x = columnCenterX(n, c);
        const off = c >= board.inUse;
        const g = svgEl(doc, 'g', { class: `bones-board-column${off ? ' bones-board-column--off' : ''}`, 'data-column': String(c) });
        g.append(svgEl(doc, 'line', { class: 'bones-board-rail', x1: String(x), x2: String(x), y1: String(RAIL_TOP), y2: String(RAIL_BOTTOM) }));
        shapes.append(g);
      });
      shapes.append(svgEl(doc, 'line', { class: 'bones-board-beam', x1: '0', x2: '1', y1: String(BOARD_BEAM_Y), y2: String(BOARD_BEAM_Y) }));
      const placed = frames ?? counterPositions(board.columns);
      const stateOf = counterPositions(board.columns);
      for (const [i, p] of placed.entries()) {
        const own = stateOf[i] as CounterPos;
        const colIn = own.column < board.inUse;
        const rect = svgEl(doc, 'rect', {
          class: `bones-board-counter bones-board-counter--${p.counter}${colIn ? '' : ' bones-board-counter--off'}`,
          x: String(p.x - (w * COUNTER_WIDTH_SHARE) / 2),
          y: String(p.y + counterShift(board.columns[own.column] as BoardColumn, own.counter, own.index) - (BOARD_COUNTER_H * COUNTER_HEIGHT_SHARE) / 2),
          width: String(w * COUNTER_WIDTH_SHARE),
          height: String(BOARD_COUNTER_H * COUNTER_HEIGHT_SHARE),
          rx: String(BOARD_COUNTER_H / 3),
          'data-column': String(p.column),
          'data-counter': `${p.counter}-${p.index}`,
        });
        shapes.append(rect);
      }
      // The outlines of the selected and the highlighted column: drawn with different dashes, and also written in the labels below.
      for (const [which, c] of [['selected', board.selected], ['highlight', board.highlight], ['mistake', mistake]] as const) {
        if (c === null) continue;
        const x = columnCenterX(n, c);
        svg.append(svgEl(doc, 'rect', { class: `bones-board-${which}`, x: String(x - w / 2 + 0.01), y: '0.01', width: String(w - 0.02), height: '0.98', rx: '0.02', 'data-column': String(c) }));
      }
    }
    const textFlags = !canvas || ctx === null; // with a drawn board the outline and tag say it; with no 2D context the words do
    board.columns.forEach((col, c) => {
      const li = h(doc, 'li', 'bones-board-label');
      li.style.order = String(n - 1 - c); // column 0 is the rightmost label
      li.append(h(doc, 'span', 'bones-board-name', canvas && col.short !== undefined ? col.short : col.label));
      if (style.numbers && !canvas) li.append(h(doc, 'span', 'bones-board-value', String(col.value)));
      // The look view draws the outline and the "Check here" tag itself, and the accessible name says selected and mistake, so its labels stay one short line.
      const flags: string[] = [];
      if (c >= board.inUse) flags.push('off');
      if (board.selected === c) flags.push('Selected');
      if (board.highlight === c && board.selected !== c) flags.push('Just moved');
      if (textFlags && flags.length > 0) li.append(h(doc, 'span', 'bones-board-flag', flags.join(', ')));
      if (textFlags && mistake === c) li.append(h(doc, 'span', 'bones-board-flag bones-board-flag--mistake', BOARD_MISTAKE_FLAG));
      labels.append(li);
    });
  };

  return {
    element: root,
    stack,
    update(input) {
      current = input;
      frames = null;
      draw();
    },
    canvas,
    shake(column) {
      if (!canvas || opts.motionOk?.() === false || opts.frames === undefined) return;
      shakeAnim = { column, t0: now() };
      root.dataset['shake'] = String(column);
      draw();
    },
    toBoard(x, y) {
      if (!canvas || size === null || current === null) return null;
      return pointToBoard(lookGeometry({ x: 0, y: 0, w: size.w, h: size.h }, current.board), x, y);
    },
    resize(w, h, dpr = 1) {
      if (!canvas) return;
      const k = Math.min(LOOK_DPR_MAX, Math.max(1, dpr));
      size = { w, h, k };
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      draw();
    },
    drawFrames(next) {
      frames = next;
      draw();
    },
    setCaption(text) {
      caption.textContent = text;
    },
    destroy() {
      if (frameId !== null) opts.frames?.cancel(frameId);
      frameId = null;
      root.remove();
    },
  };
}

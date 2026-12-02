// Drawing the counter board (task 15.5). An SVG for the shapes and a real text list for the labels and numbers, so nothing is told by colour
// alone. All colours, glow and spacing come from the shared tokens in components.css. Nothing moves except under `MovePlayer`, which is
// static under Reduced_Motion.
import { BOARD_BEAM_Y, BOARD_COUNTER_H, BOARD_COUNTER_HEIGHT_SHARE as COUNTER_HEIGHT_SHARE, BOARD_COUNTER_WIDTH_SHARE as COUNTER_WIDTH_SHARE } from '../constants';
import { h, svgEl } from '../ui/dom';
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

export function renderBoard(doc: Document): BoardView {
  const root = h(doc, 'figure', 'bones-board');
  const stack = h(doc, 'div', 'bones-board-stack');
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 1 1', class: 'bones-board-svg', role: 'img' });
  stack.append(svg);
  const labels = h(doc, 'ul', 'bones-board-labels');
  labels.setAttribute('aria-hidden', 'true'); // the same words are in the accessible name of the drawing
  const caption = h(doc, 'figcaption', 'bones-board-caption');
  root.append(stack, labels, caption);
  let current: BoardInput | null = null;
  let frames: readonly CounterPos[] | null = null;

  const draw = (): void => {
    if (current === null) return;
    const { board, mode, liveText } = current;
    const mistake = current.mistakeColumn !== undefined && current.mistakeColumn !== null && current.mistakeColumn >= 0 && current.mistakeColumn < board.columns.length ? current.mistakeColumn : null;
    const style = modeStyle(mode);
    root.className = `bones-board bones-board--${mode}`;
    root.dataset['mode'] = mode;
    svg.setAttribute('aria-label', boardName(board, liveText, mistake));
    svg.replaceChildren();
    labels.replaceChildren();
    if (!style.drawn) return;
    const n = board.columns.length;
    const w = columnWidth(n);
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
    board.columns.forEach((col, c) => {
      const li = h(doc, 'li', 'bones-board-label');
      li.style.order = String(n - 1 - c); // column 0 is the rightmost label
      li.append(h(doc, 'span', 'bones-board-name', col.label));
      if (style.numbers) li.append(h(doc, 'span', 'bones-board-value', String(col.value)));
      const flags: string[] = [];
      if (c >= board.inUse) flags.push('off');
      if (board.selected === c) flags.push('Selected');
      if (board.highlight === c && board.selected !== c) flags.push('Just moved');
      if (flags.length > 0) li.append(h(doc, 'span', 'bones-board-flag', flags.join(', ')));
      if (mistake === c) li.append(h(doc, 'span', 'bones-board-flag bones-board-flag--mistake', BOARD_MISTAKE_FLAG));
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
    drawFrames(next) {
      frames = next;
      draw();
    },
    setCaption(text) {
      caption.textContent = text;
    },
    destroy() {
      root.remove();
    },
  };
}

// The look of the counter board in pixels (screens-look, design "Board geometry"). Pure: a frame rectangle and a board in, rectangles out.
// Every pixel size is the brief's size at the 1280x720 reference (frame 504 px tall) and scales with the frame height.
import { BOARD_BEAM_Y, LOOK_BEAD_BEAM_GAP_PX, LOOK_BEAD_H_PX, LOOK_BEAD_W_PX, LOOK_BEAM_DOT_PX, LOOK_BEAM_THICK_PX, LOOK_FRAME_RADIUS_PX, LOOK_FRAME_THICK_PX, LOOK_REF_FRAME_H_PX } from '../constants';
import type { Rect } from '../stage/rect';
import { columnCenterX } from './layout';
import type { BoardState, CounterColumn, CounterKind } from './types';

const LOWER_BEADS = 4;

export interface CounterBox {
  readonly column: number;
  readonly counter: CounterKind;
  /** The upper counter is 1; lower counters are 1 to 4 counted from the beam. */
  readonly index: number;
  readonly rect: Rect;
  /** True when the counter touches the beam (it sits at the beam gap from it). */
  readonly active: boolean;
}

export interface ColumnLine {
  readonly column: number;
  readonly x: number;
  readonly y0: number;
  readonly y1: number;
  /** The text under the column line: the column's label, or its number when the label is empty. */
  readonly label: string;
}

export interface LookGeometry {
  /** The scale from the reference size: `frame.h / LOOK_REF_FRAME_H_PX`. */
  readonly scale: number;
  readonly outer: Rect;
  readonly radius: number;
  readonly inner: Rect;
  readonly beam: Rect;
  /** The dot on the ones column line (column 0, the learner's right). `r` is its radius. */
  readonly beamDot: { readonly x: number; readonly y: number; readonly r: number };
  /** The gap in px between an active counter and the beam. */
  readonly gap: number;
  readonly lines: readonly ColumnLine[];
  readonly counters: readonly CounterBox[];
}

/** Whether a counter touches the beam, from the counter model: the upper counter when set, a lower counter when it is among the raised ones. */
export function isActive(col: CounterColumn, counter: CounterKind, index: number): boolean {
  return counter === 'upper' ? col.upper === 1 : index <= col.lower;
}

/** Every rectangle of the counter board drawn in `frame`. Column 0 is the rightmost column line (one convention, `columnCenterX`). */
export function lookGeometry(frame: Rect, board: BoardState): LookGeometry {
  const scale = frame.h / LOOK_REF_FRAME_H_PX;
  const thick = LOOK_FRAME_THICK_PX * scale;
  const inner: Rect = { x: frame.x + thick, y: frame.y + thick, w: Math.max(0, frame.w - 2 * thick), h: Math.max(0, frame.h - 2 * thick) };
  const beamH = LOOK_BEAM_THICK_PX * scale;
  const beamMid = inner.y + inner.h * BOARD_BEAM_Y;
  const beam: Rect = { x: inner.x, y: beamMid - beamH / 2, w: inner.w, h: beamH };
  const n = board.columns.length;
  const gap = LOOK_BEAD_BEAM_GAP_PX * scale;
  const bw = LOOK_BEAD_W_PX * scale;
  const bh = LOOK_BEAD_H_PX * scale;

  const lines: ColumnLine[] = [];
  const counters: CounterBox[] = [];
  board.columns.forEach((col, c) => {
    const x = inner.x + columnCenterX(n, c) * inner.w;
    const label = col.label.trim().length > 0 ? col.label : String(c);
    lines.push({ column: c, x, y0: inner.y, y1: inner.y + inner.h, label });
    const box = (y: number): Rect => ({ x: x - bw / 2, y, w: bw, h: bh });
    // Upper counter: at the beam it sits one gap above it; at rest it sits one gap below the top edge.
    const upActive = isActive(col, 'upper', 1);
    counters.push({ column: c, counter: 'upper', index: 1, active: upActive, rect: box(upActive ? beam.y - gap - bh : inner.y + gap) });
    // Lower counters: at the beam they stack from one gap below it; at rest they stack up from one gap above the bottom edge.
    for (let k = 1; k <= LOWER_BEADS; k++) {
      const active = isActive(col, 'lower', k);
      counters.push({ column: c, counter: 'lower', index: k, active, rect: box(active ? beam.y + beam.h + gap + (k - 1) * bh : inner.y + inner.h - gap - (LOWER_BEADS + 1 - k) * bh) });
    }
  });
  const ones = lines.find((r) => r.column === 0);
  return {
    scale,
    outer: frame,
    radius: LOOK_FRAME_RADIUS_PX * scale,
    inner,
    beam,
    beamDot: { x: ones ? ones.x : inner.x + inner.w / 2, y: beamMid, r: (LOOK_BEAM_DOT_PX * scale) / 2 },
    gap,
    lines,
    counters,
  };
}

/**
 * A pixel point on the drawn board (relative to the same origin as `frame`) as a point in board units, which `counterAt` reads:
 * x is the share of the inner width, y the share of the inner height. The touch model and the drawing stay one coordinate system.
 */
export function pointToBoard(g: LookGeometry, x: number, y: number): { readonly x: number; readonly y: number } {
  return { x: g.inner.w > 0 ? (x - g.inner.x) / g.inner.w : 0, y: g.inner.h > 0 ? (y - g.inner.y) / g.inner.h : 0 };
}

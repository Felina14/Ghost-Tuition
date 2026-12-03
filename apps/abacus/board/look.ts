// The look of the counter board in pixels (screens-look, design "Board geometry"). Pure: a frame rectangle and a board in, rectangles out.
// Every pixel size is the brief's size at the 1280x720 reference (frame 504 px tall) and scales with the frame height.
import { BOARD_BEAM_Y, LOOK_BEAD_BEAM_GAP_PX, LOOK_BEAD_H_PX, LOOK_BEAD_STACK_GAP_PX, LOOK_COLUMN_GAP_PX, LOOK_BEAD_W_PX, LOOK_BEAM_DOT_PX, LOOK_BEAM_THICK_PX, LOOK_FRAME_RADIUS_PX, LOOK_FRAME_THICK_PX, LOOK_REF_FRAME_H_PX } from './constants';
import type { Rect } from '../../../skeleton/index';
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
  /** The text under the column line: the column's short name, else its label, or its number when the label is empty. */
  readonly label: string;
}

export interface LookGeometry {
  /** The scale from the reference size: `frame.h / LOOK_REF_FRAME_H_PX`. */
  readonly scale: number;
  readonly outer: Rect;
  readonly radius: number;
  readonly inner: Rect;
  readonly beam: Rect;
  /** The dot on the ones column (column 0, the learner's right). `r` is its radius. */
  readonly beamDot: { readonly x: number; readonly y: number; readonly r: number };
  /** The gap in px between an active counter and the beam. */
  readonly gap: number;
  /** The columns of the board, one line each. Column 0 is rightmost. */
  readonly lines: readonly ColumnLine[];
  readonly counters: readonly CounterBox[];
  /** Spare columns to the left of the board's own, drawn at rest so the counters fill the frame like a real counter board. Not part of the board; nothing can be touched there. */
  readonly idleLines: readonly ColumnLine[];
  readonly idleCounters: readonly CounterBox[];
  /** The board's own columns together: left edge and width in px. The labels and the touch map use it. */
  readonly group: { readonly x: number; readonly w: number };
}

/** Whether a counter touches the beam, from the counter model: the upper counter when set, a lower counter when it is among the raised ones. */
export function isActive(col: CounterColumn, counter: CounterKind, index: number): boolean {
  return counter === 'upper' ? col.upper === 1 : index <= col.lower;
}

/**
 * Every rectangle of the counter board drawn in `frame`. Column 0 is the rightmost (one convention, `columnCenterX`'s order).
 * Columns are spaced a counter width plus `LOOK_COLUMN_GAP_PX` apart, so neighbours nearly touch; when the frame is wider than the board's own
 * columns need, spare columns fill both sides so there is no wide empty field, and the board's own columns are in the middle.
 */
export function lookGeometry(frame: Rect, board: BoardState): LookGeometry {
  const scale = frame.h / LOOK_REF_FRAME_H_PX;
  const thick = LOOK_FRAME_THICK_PX * scale;
  const inner: Rect = { x: frame.x + thick, y: frame.y + thick, w: Math.max(0, frame.w - 2 * thick), h: Math.max(0, frame.h - 2 * thick) };
  const beamH = LOOK_BEAM_THICK_PX * scale;
  const beamMid = inner.y + inner.h * BOARD_BEAM_Y;
  const beam: Rect = { x: inner.x, y: beamMid - beamH / 2, w: inner.w, h: beamH };
  const n = board.columns.length;
  const gap = LOOK_BEAD_BEAM_GAP_PX * scale;
  const side = LOOK_COLUMN_GAP_PX * scale;
  // Wanted spacing: a counter plus the side gap. When the frame is too narrow for the board's own columns, they share the width instead.
  let pitch = LOOK_BEAD_W_PX * scale + side;
  if (n > 0 && inner.w / n < pitch) pitch = inner.w / n;
  const bw = Math.max(1, Math.min(LOOK_BEAD_W_PX * scale, pitch - side));
  const bh = LOOK_BEAD_H_PX * scale;
  const total = Math.max(n, pitch > 0 ? Math.floor(inner.w / pitch + 1e-9) : n);
  // The board's own columns sit in the middle, with the spare ones on both sides, as on a real counter board whose unit column is marked by the dot.
  const leftSpare = Math.ceil((total - n) / 2);
  const left = inner.x + (inner.w - total * pitch) / 2;
  const stack = LOOK_BEAD_STACK_GAP_PX * scale;

  const lines: ColumnLine[] = [];
  const counters: CounterBox[] = [];
  const idleLines: ColumnLine[] = [];
  const idleCounters: CounterBox[] = [];
  let spareId = n;
  for (let slot = 0; slot < total; slot++) {
    const isOwn = slot >= leftSpare && slot < leftSpare + n;
    const c = isOwn ? leftSpare + n - 1 - slot : spareId++;
    const own = isOwn ? (board.columns[c] as BoardState['columns'][number]) : null;
    const col: CounterColumn = own ?? { upper: 0, lower: 0 };
    const x = left + (slot + 0.5) * pitch;
    const label = own === null ? '' : own.short !== undefined ? own.short : own.label.trim().length > 0 ? own.label : String(c);
    const line: ColumnLine = { column: c, x, y0: inner.y, y1: inner.y + inner.h, label };
    const outLines = own ? lines : idleLines;
    const outCounters = own ? counters : idleCounters;
    outLines.push(line);
    const box = (y: number): Rect => ({ x: x - bw / 2, y, w: bw, h: bh });
    // Upper counter: at the beam it sits one beam gap above it; at rest it sits one beam gap below the top edge.
    const upActive = isActive(col, 'upper', 1);
    outCounters.push({ column: c, counter: 'upper', index: 1, active: upActive, rect: box(upActive ? beam.y - gap - bh : inner.y + gap) });
    // Lower counters: at the beam they stack down from one beam gap below it; at rest they stack up from one beam gap above the bottom edge.
    // Neighbours in a stack leave `stack` px between them, so two counters never overlap.
    for (let k = 1; k <= LOWER_BEADS; k++) {
      const active = isActive(col, 'lower', k);
      const y = active
        ? beam.y + beam.h + gap + (k - 1) * (bh + stack)
        : inner.y + inner.h - gap - (LOWER_BEADS + 1 - k) * bh - (LOWER_BEADS - k) * stack;
      outCounters.push({ column: c, counter: 'lower', index: k, active, rect: box(y) });
    }
  }
  const ones = lines.find((r) => r.column === 0);
  return {
    scale,
    outer: frame,
    radius: LOOK_FRAME_RADIUS_PX * scale,
    inner,
    beam,
    beamDot: { x: ones ? ones.x : inner.x + inner.w / 2, y: beamMid, r: Math.max(2.5, (LOOK_BEAM_DOT_PX * scale) / 2) },
    gap,
    lines,
    counters,
    idleLines,
    idleCounters,
    group: { x: left + leftSpare * pitch, w: n * pitch },
  };
}

/**
 * A pixel point on the drawn board (relative to the same origin as `frame`) as a point in board units, which `counterAt` reads:
 * x is the share of the board's own columns' width (`group`), y the share of the inner height. The touch model and the drawing stay one coordinate system.
 */
export function pointToBoard(g: LookGeometry, x: number, y: number): { readonly x: number; readonly y: number } {
  return { x: g.group.w > 0 ? (x - g.group.x) / g.group.w : 0, y: g.inner.h > 0 ? (y - g.inner.y) / g.inner.h : 0 };
}

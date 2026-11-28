// The counter board layout (task 15.1). Pure. The board is square and measured in width units, so a touch point (width units)
// and the drawing agree. Column 0 is the rightmost column, whether or not the preview is drawn mirrored.
import { BOARD_BEAM_Y, BOARD_COUNTER_H } from '../constants';
import type { CounterColumn, CounterKind, CounterPos, CounterRef } from './types';

const LOWER_COUNTERS = 4;

/** Width of one column, as a fraction of the board width. */
export function columnWidth(columns: number): number {
  return 1 / columns;
}

/** Board x of the centre of column `c`: column 0 is rightmost. */
export function columnCenterX(columns: number, c: number): number {
  return (columns - c - 0.5) / columns;
}

/** The column under a board x (0 to 1). A value outside 0..1 gives the nearest column. */
export function columnAtX(columns: number, x: number): number {
  const slot = Math.min(columns - 1, Math.max(0, Math.floor(x * columns)));
  return columns - 1 - slot;
}

/** Centre y of the upper counter: next to the beam when set, one and a half counter heights higher when away. */
export function upperCounterY(set: boolean): number {
  return set ? BOARD_BEAM_Y - BOARD_COUNTER_H / 2 : BOARD_BEAM_Y - 2 * BOARD_COUNTER_H;
}

/** Centre y of lower counter `k` (1 to 4, counted from the beam): just below the beam when raised, at the bottom of the column when away. */
export function lowerCounterY(k: number, raised: boolean): number {
  return raised ? BOARD_BEAM_Y + BOARD_COUNTER_H * (k - 0.5) : 1 - BOARD_COUNTER_H * (LOWER_COUNTERS + 0.5 - k);
}

/** Every counter of the board and where it is, in a fixed order: by column, the upper counter first, then the lower counters from the beam. */
export function counterPositions(columns: readonly CounterColumn[]): CounterPos[] {
  const out: CounterPos[] = [];
  columns.forEach((col, c) => {
    const x = columnCenterX(columns.length, c);
    out.push({ column: c, counter: 'upper', index: 1, x, y: upperCounterY(col.upper === 1) });
    for (let k = 1; k <= LOWER_COUNTERS; k++) out.push({ column: c, counter: 'lower', index: k, x, y: lowerCounterY(k, k <= col.lower) });
  });
  return out;
}

/**
 * The counter under a board point, or null: the nearest counter in the column that holds the point (0 to 1 across the board) whose centre is
 * within half a counter height. A tie goes to the first in the fixed order of `counterPositions`.
 */
export function counterAt(columns: readonly CounterColumn[], x: number, y: number): CounterRef | null {
  if (columns.length === 0 || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1) return null;
  // `columnAtX` puts every x from 0 to 1 inside exactly one column, so no separate distance check is needed (and one would give a wrong
  // null at a column edge, where rounding can put x a hair outside half a column).
  const c = columnAtX(columns.length, x);
  let best: CounterRef | null = null;
  let bestDist = Infinity;
  for (const p of counterPositions(columns)) {
    if (p.column !== c) continue;
    const d = Math.abs(y - p.y);
    if (d <= BOARD_COUNTER_H / 2 && d < bestDist) {
      best = { column: p.column, counter: p.counter as CounterKind, index: p.index };
      bestDist = d;
    }
  }
  return best;
}

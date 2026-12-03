// The number a board shows (screens-look P11). Pure; it reads the board and judges nothing.
import type { BoardState } from './types';

/**
 * What the whole board shows: its `total` when it gives one, otherwise the sum of every column's `value`. Every column of the board is drawn as part of
 * it (in use for this item or not), so every column counts.
 */
export function boardValue(board: BoardState): number {
  if (board.total !== undefined) return board.total;
  let sum = 0;
  for (const c of board.columns) sum += c.value;
  return sum;
}

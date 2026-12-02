// The number a board shows (screens-look P11). Pure; it reads the board and judges nothing.
import type { BoardState } from './types';

/** The sum of the values of the columns in use (columns 0 to `inUse - 1`). Columns not in use are drawn dimmed and add nothing. */
export function boardValue(board: BoardState): number {
  let sum = 0;
  for (let c = 0; c < board.columns.length && c < board.inUse; c++) sum += (board.columns[c] as { value: number }).value;
  return sum;
}

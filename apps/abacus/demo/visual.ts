// The visual of one demonstration step, as this App draws it (true-skeleton task 4). The Skeleton keeps a step's visual as opaque JSON and passes it
// back to the work view; only this App reads it.
import type { JsonValue } from '../../../skeleton/index';
import { readBoard } from '../board/read';
import type { BoardState } from '../board/types';

/** One thing a demonstration step shows on the board. */
export type DemoVisual = { readonly kind: 'board'; readonly board: BoardState };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The board of a step's visual, when the visual is a valid `{ kind: 'board', board }`; null for anything else. Pure. Only the drawing reads it. */
export function boardVisual(v: JsonValue | null | undefined): BoardState | null {
  return isObj(v) && v['kind'] === 'board' ? readBoard(v['board']) : null;
}

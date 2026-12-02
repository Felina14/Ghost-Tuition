// Strict reading of what an App's Interpreter commits (task 15.3). Pure. Anything that is not exactly the board shape gives null.
import { BOARD_LABEL_MAX_CHARS, BOARD_MAX_COLUMNS, BOARD_SHORT_MAX_CHARS } from '../constants';
import type { BoardColumn, BoardState } from './types';

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
const sameKeys = (o: Record<string, unknown>, keys: readonly string[]): boolean => {
  const have = Object.keys(o).sort();
  const want = [...keys].sort();
  return have.length === want.length && have.every((k, i) => k === want[i]);
};
const chars = (s: string): number => Array.from(s).length;
const isIndex = (v: unknown, n: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;

function readColumn(v: unknown): BoardColumn | null {
  if (!isPlain(v) || !(sameKeys(v, ['upper', 'lower', 'value', 'label']) || sameKeys(v, ['upper', 'lower', 'value', 'label', 'short']))) return null;
  const { upper, lower, value, label, short } = v;
  if (upper !== 0 && upper !== 1) return null;
  if (typeof lower !== 'number' || !Number.isInteger(lower) || lower < 0 || lower > 4) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (typeof label !== 'string' || label.trim().length === 0 || chars(label) > BOARD_LABEL_MAX_CHARS) return null;
  if (short !== undefined && (typeof short !== 'string' || short.trim().length === 0 || chars(short) > BOARD_SHORT_MAX_CHARS)) return null;
  return { upper, lower: lower as BoardColumn['lower'], value, label, ...(short !== undefined ? { short } : {}) };
}

/** The board, or null for any malformed shape: a column count outside 1 to `BOARD_MAX_COLUMNS`, counts out of range, a bad label, short name or value, `inUse`, `selected` or `highlight` out of range. */
export function readBoard(json: unknown): BoardState | null {
  if (!isPlain(json) || !(sameKeys(json, ['columns', 'inUse', 'selected', 'highlight']) || sameKeys(json, ['columns', 'inUse', 'selected', 'highlight', 'total']))) return null;
  const { columns, inUse, selected, highlight, total } = json;
  if (total !== undefined && (typeof total !== 'number' || !Number.isFinite(total))) return null;
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > BOARD_MAX_COLUMNS) return null;
  const read: BoardColumn[] = [];
  for (const c of columns) {
    const col = readColumn(c);
    if (col === null) return null;
    read.push(col);
  }
  const n = read.length;
  if (typeof inUse !== 'number' || !Number.isInteger(inUse) || inUse < 1 || inUse > n) return null;
  if (selected !== null && !isIndex(selected, n)) return null;
  if (highlight !== null && !isIndex(highlight, n)) return null;
  return { columns: read, inUse, selected: selected as number | null, highlight: highlight as number | null, ...(total !== undefined ? { total } : {}) };
}

export interface CommittedView {
  /** The `board` key was there, valid or not. */
  readonly hasBoard: boolean;
  readonly board: BoardState | null;
  /** `live.text`, or an empty string. */
  readonly liveText: string;
}

/** Reads `board` and `live.text` out of what an Interpreter committed. Never throws. */
export function readCommitted(committed: unknown): CommittedView {
  if (!isPlain(committed)) return { hasBoard: false, board: null, liveText: '' };
  const live = committed['live'];
  const text = isPlain(live) && typeof live['text'] === 'string' ? live['text'] : '';
  return { hasBoard: 'board' in committed, board: 'board' in committed ? readBoard(committed['board']) : null, liveText: text };
}

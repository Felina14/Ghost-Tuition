import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_LABEL_MAX_CHARS, BOARD_MAX_COLUMNS } from '../constants';
import { readBoard, readCommitted } from './read';
import type { BoardState } from './types';

const arbColumn = fc.record({
  upper: fc.constantFrom(0, 1),
  lower: fc.integer({ min: 0, max: 4 }),
  value: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  label: fc.string({ minLength: 1, maxLength: BOARD_LABEL_MAX_CHARS }).filter((s) => s.trim().length > 0 && Array.from(s).length <= BOARD_LABEL_MAX_CHARS),
});
const arbValid = fc
  .array(arbColumn, { minLength: 1, maxLength: BOARD_MAX_COLUMNS })
  .chain((columns) =>
    fc.record({
      columns: fc.constant(columns),
      inUse: fc.integer({ min: 1, max: columns.length }),
      selected: fc.option(fc.integer({ min: 0, max: columns.length - 1 }), { nil: null }),
      highlight: fc.option(fc.integer({ min: 0, max: columns.length - 1 }), { nil: null }),
    }),
  );

describe('A6 (reader part): readBoard is strict (Req 9.3, 19.4)', () => {
  it('returns every valid board unchanged', () => {
    fc.assert(
      fc.property(arbValid, (json) => {
        const read = readBoard(json);
        expect(read).not.toBeNull();
        expect(read).toEqual(json as BoardState);
        // A copy: changing the input afterwards does not change the board it gave.
        expect(read).not.toBe(json);
      }),
    );
  });

  it('never throws and gives null for arbitrary JSON, unless it is a valid board', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (json) => {
        const r = readBoard(json);
        if (r !== null) expect(r).toEqual(json as unknown as BoardState);
      }),
    );
    for (const v of [undefined, null, 0, '', [], {}, () => 1, Symbol('x'), 10n] as unknown[]) expect(readBoard(v)).toBeNull();
  });

  it('gives null for each kind of damage to a valid board', () => {
    const good = { columns: [{ upper: 0, lower: 2, value: 2, label: 'One' }, { upper: 1, lower: 0, value: 50, label: 'Tens' }], inUse: 2, selected: 0, highlight: null };
    const damage: ReadonlyArray<readonly [string, (b: Record<string, unknown> & { columns: Array<Record<string, unknown>> }) => void]> = [
      ['no columns', (b) => (b.columns = [])],
      ['too many columns', (b) => (b.columns = Array.from({ length: BOARD_MAX_COLUMNS + 1 }, () => ({ upper: 0, lower: 0, value: 0, label: 'x' })))],
      ['columns not a list', (b) => ((b as Record<string, unknown>)['columns'] = {})],
      ['upper 2', (b) => (b.columns[0]!['upper'] = 2)],
      ['upper as text', (b) => (b.columns[0]!['upper'] = '1')],
      ['lower 5', (b) => (b.columns[0]!['lower'] = 5)],
      ['lower -1', (b) => (b.columns[0]!['lower'] = -1)],
      ['lower 1.5', (b) => (b.columns[0]!['lower'] = 1.5)],
      ['value NaN', (b) => (b.columns[0]!['value'] = Number.NaN)],
      ['value Infinity', (b) => (b.columns[0]!['value'] = Number.POSITIVE_INFINITY)],
      ['value as text', (b) => (b.columns[0]!['value'] = '2')],
      ['label missing', (b) => delete b.columns[0]!['label']],
      ['label empty', (b) => (b.columns[0]!['label'] = '')],
      ['label blank', (b) => (b.columns[0]!['label'] = '   ')],
      ['label too long', (b) => (b.columns[0]!['label'] = 'x'.repeat(BOARD_LABEL_MAX_CHARS + 1))],
      ['label not text', (b) => (b.columns[0]!['label'] = 5)],
      ['extra column field', (b) => (b.columns[0]!['extra'] = 1)],
      ['inUse 0', (b) => (b['inUse'] = 0)],
      ['inUse too big', (b) => (b['inUse'] = 3)],
      ['inUse fraction', (b) => (b['inUse'] = 1.5)],
      ['selected out of range', (b) => (b['selected'] = 2)],
      ['selected negative', (b) => (b['selected'] = -1)],
      ['selected fraction', (b) => (b['selected'] = 0.5)],
      ['selected missing', (b) => delete b['selected']],
      ['highlight out of range', (b) => (b['highlight'] = 9)],
      ['highlight as text', (b) => (b['highlight'] = '0')],
      ['extra board field', (b) => (b['mode'] = 'faded')],
    ];
    expect(readBoard(good)).not.toBeNull();
    for (const [name, change] of damage) {
      const copy = structuredClone(good) as Record<string, unknown> & { columns: Array<Record<string, unknown>> };
      change(copy);
      expect(readBoard(copy), name).toBeNull();
    }
  });

  it('counts a label in characters, not in UTF-16 units', () => {
    const col = (label: string) => ({ upper: 0, lower: 0, value: 0, label });
    const board = (label: string) => ({ columns: [col(label)], inUse: 1, selected: null, highlight: null });
    expect(readBoard(board('😀'.repeat(BOARD_LABEL_MAX_CHARS)))).not.toBeNull();
    expect(readBoard(board('😀'.repeat(BOARD_LABEL_MAX_CHARS + 1)))).toBeNull();
  });
});

describe('readCommitted', () => {
  const board = { columns: [{ upper: 0, lower: 0, value: 0, label: 'One' }], inUse: 1, selected: null, highlight: null };

  it('reads the board and the live text out of what an Interpreter committed', () => {
    expect(readCommitted({ board, live: { text: 'Total 0.' }, other: 1 })).toEqual({ hasBoard: true, board, liveText: 'Total 0.' });
  });

  it('says there was a board even when it is not valid, so it can be reported once', () => {
    expect(readCommitted({ board: { columns: [] } })).toEqual({ hasBoard: true, board: null, liveText: '' });
    expect(readCommitted({ prompt: { text: 'x' } })).toEqual({ hasBoard: false, board: null, liveText: '' });
  });

  it('never throws and gives no live text unless it is text', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (json) => {
        const c = readCommitted(json);
        expect(typeof c.liveText).toBe('string');
        expect(c.board === null || c.hasBoard).toBe(true);
      }),
    );
    expect(readCommitted({ board, live: { text: 5 } }).liveText).toBe('');
    expect(readCommitted({ board, live: 'x' }).liveText).toBe('');
    for (const v of [undefined, null, 3, 'x', []] as unknown[]) expect(readCommitted(v)).toEqual({ hasBoard: false, board: null, liveText: '' });
  });
});

describe('the optional short name of a column (screens-look)', () => {
  const base = { upper: 0, lower: 0, value: 0, label: 'Rod 0: ones' };
  const board = (col: Record<string, unknown>) => ({ columns: [col], inUse: 1, selected: null, highlight: null });

  it('keeps a short name of 1 to BOARD_SHORT_MAX_CHARS characters, and a column without one is unchanged', async () => {
    const { BOARD_SHORT_MAX_CHARS } = await import('../constants');
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: BOARD_SHORT_MAX_CHARS }).filter((s) => s.trim().length > 0 && Array.from(s).length <= BOARD_SHORT_MAX_CHARS), (short) => {
        expect(readBoard(board({ ...base, short }))?.columns[0]?.short).toBe(short);
      }),
    );
    expect(readBoard(board(base))?.columns[0]).toEqual(base);
  });

  it('rejects an empty, blank, too long or non-text short name, and any other extra key', () => {
    for (const short of ['', '   ', '1234567', 5, null]) expect(readBoard(board({ ...base, short })), String(short)).toBeNull();
    expect(readBoard(board({ ...base, extra: 'x' }))).toBeNull();
  });
});

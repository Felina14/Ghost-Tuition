import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardArb } from '../../../tests/fixtures/boardArb';
import { boardValue } from './value';

describe('boardValue (screens-look P11)', () => {
  it('is the sum of every column value when the board gives no total (independent reference)', () => {
    fc.assert(
      fc.property(boardArb(1, 8), (board) => {
        let want = 0;
        for (const c of board.columns) want += c.value;
        expect(boardValue(board)).toBe(want);
      }),
    );
  });

  it('is the board total when it gives one', () => {
    fc.assert(fc.property(boardArb(1, 8), fc.integer({ min: 0, max: 99999 }), (board, total) => void expect(boardValue({ ...board, total })).toBe(total)));
  });

  it('counts columns that are not in use, since they are drawn as part of the board', () => {
    const col = (value: number) => ({ upper: 0 as const, lower: 0 as const, value, label: 'c' });
    expect(boardValue({ columns: [col(5), col(30), col(400)], inUse: 2, selected: null, highlight: null })).toBe(435);
  });
});

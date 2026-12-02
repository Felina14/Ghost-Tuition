import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardArb } from '../../tests/fixtures/boardArb';
import { boardValue } from './value';

describe('boardValue (screens-look P11)', () => {
  it('is the sum of the values of the columns in use (independent reference)', () => {
    fc.assert(
      fc.property(boardArb(1, 8), (board) => {
        let want = 0;
        board.columns.forEach((c, i) => {
          if (i < board.inUse) want += c.value;
        });
        expect(boardValue(board)).toBe(want);
      }),
    );
  });

  it('ignores columns that are not in use', () => {
    const col = (value: number) => ({ upper: 0 as const, lower: 0 as const, value, label: '' });
    expect(boardValue({ columns: [col(5), col(30), col(400)], inUse: 2, selected: null, highlight: null })).toBe(35);
  });
});

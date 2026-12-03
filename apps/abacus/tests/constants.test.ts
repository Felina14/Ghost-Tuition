import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_STROKE_EXTENT } from '../../../skeleton/index';
import { BOARD_BEAM_Y, BOARD_COUNTER_H } from '../board/constants';
import * as c from '../constants';

describe('abacus constants (A14)', () => {
  it('has a comment line directly above every exported constant', () => {
    const lines = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8').split('\n');
    let seen = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      seen++;
      const above = (lines[i - 1] ?? '').trim();
      expect(above.startsWith('/**') || above.startsWith('//') || above.endsWith('*/'), line).toBe(true);
      expect(above.length, line).toBeGreaterThan(12);
    });
    expect(seen).toBe(Object.keys(c).length);
  });

  it('has the design starting values', () => {
    expect(c.DIRECTION_MIN_TRAVEL).toBe(0.04);
    expect(c.MAX_ANSWER).toBe(999);
    expect(c.MAX_ANSWER_WORDS).toBe(6);
  });

  it('takes the tap extent from the Skeleton and keeps thresholds consistent', () => {
    expect(c.TAP_MAX_EXTENT).toBe(MIN_STROKE_EXTENT);
    expect(c.DIRECTION_MIN_TRAVEL).toBeLessThan(BOARD_COUNTER_H);
    // The board geometry is the Skeleton's, not the App's.
    expect('BEAM_Y' in c || 'BEAD_H' in c).toBe(false);
    expect(BOARD_BEAM_Y + 4 * BOARD_COUNTER_H).toBeLessThanOrEqual(1);
  });

  it('has the abacus-solver constants with documented values and ranges (abacus-solver design.md)', () => {
    expect(c.SOLVER_RODS).toBe(3);
    expect(10 ** c.SOLVER_RODS - 1).toBe(c.MAX_ANSWER);
    expect(c.MAX_SUM_TEXT_CHARS).toBe(40);
    expect(c.MAX_SUM_TEXT_CHARS).toBeGreaterThanOrEqual('999 minus 999 = ?'.length);
    expect(c.MAX_SOLVER_MOVES).toBe(18);
    expect(c.MAX_SOLVER_MOVES).toBe(3 * 3 * 2);
    expect(c.MAX_TRAIL_LENGTH).toBe(200);
    expect(c.ASK_ITEM_ID_PREFIX).toBe('ask-');
    expect(c.ASK_TAG).toBe('ask');
    expect([...c.METHOD_NAMES]).toEqual(['direct', 'five-complement', 'ten-complement', 'combined']);
  });
});

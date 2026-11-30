import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOARD_BEAM_Y, BOARD_COUNTER_H, MIN_STROKE_EXTENT } from '../../../skeleton/index';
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
    expect(c.GESTURE_START_MOVE).toBe(0.08);
    expect(c.FINGER_MOVE_MIN).toBe(0.25);
    expect(c.FINGER_DOMINANCE_MARGIN).toBe(0.12);
    expect(c.REST_STEP_EPS).toBe(0.02);
    expect(c.GESTURE_SETTLE_MS).toBe(150);
    expect(c.GESTURE_TIMEOUT_MS).toBe(1500);
    expect(c.DIRECTION_MIN_TRAVEL).toBe(0.04);
    expect(c.BEAD_PITCH_AIR).toBe(0.06);
    expect(c.BEAM_Y_AIR).toBe(0.5);
    expect(c.ATTEMPT_HOLD_MS).toBe(1500);
    expect(c.HOLD_STILL_EPS).toBe(0.01);
    expect(c.MAX_ANSWER).toBe(999);
    expect(c.MAX_ANSWER_WORDS).toBe(6);
    expect([c.TIP_THUMB, c.TIP_INDEX, ...c.TIP_OTHERS]).toEqual([4, 8, 12, 16, 20]);
  });

  it('takes the tap extent from the Skeleton and keeps thresholds consistent', () => {
    expect(c.TAP_MAX_EXTENT).toBe(MIN_STROKE_EXTENT);
    expect(c.FINGER_DOMINANCE_MARGIN).toBeLessThan(c.FINGER_MOVE_MIN);
    expect(c.GESTURE_START_MOVE).toBeLessThan(c.FINGER_MOVE_MIN);
    expect(c.DIRECTION_MIN_TRAVEL).toBeLessThan(c.BEAD_PITCH_AIR);
    expect(c.BEAM_Y_AIR).toBeGreaterThan(0);
    expect(c.BEAM_Y_AIR).toBeLessThan(1);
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

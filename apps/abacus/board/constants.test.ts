import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOK_BAR_PX, LOOK_LABEL_STRIP_PX, LOOK_READOUT_STRIP_PX } from '../../../skeleton/index';
import * as c from './constants';

// The board's own constants, which moved here from the Skeleton with their code (true-skeleton task 4). The values and the relations are the ones the
// Skeleton's constant tests checked before (task 15, task 16, screens-look P2, skeleton-extensions), and every constant keeps its rationale comment.
describe('the board constants', () => {
  it('has the counter-board values (task 15)', () => {
    expect([c.BOARD_BEAM_Y, c.BOARD_COUNTER_H, c.BOARD_MAX_COLUMNS, c.BOARD_LABEL_MAX_CHARS]).toEqual([0.3, 0.1, 8, 40]);
    expect(c.BOARD_BEAM_Y + 4 * c.BOARD_COUNTER_H).toBeLessThanOrEqual(1);
  });

  it('has the prompt-token values (task 16); the fade is slower than 3 changes a second, so it is never a flash', () => {
    expect([c.PROMPT_MAX_CHARS, c.BANISH_MS, c.PROMPT_GHOST_PX]).toEqual([40, 900, 32]);
    expect(c.BANISH_MS).toBeGreaterThanOrEqual(1000 / 3);
  });

  it('has the Look bar board sizes from Felina\'s brief (screens-look P2)', () => {
    expect([c.LOOK_FRAME_THICK_PX, c.LOOK_FRAME_RADIUS_PX, c.LOOK_BEAD_W_PX, c.LOOK_BEAD_H_PX, c.LOOK_BEAD_BEAM_GAP_PX]).toEqual([14, 18, 64, 40, 6]);
    expect([c.LOOK_BEAD_SLIDE_MS, c.LOOK_BOARD_WIDTH_FRACTION, c.LOOK_BOARD_HEIGHT_FRACTION, c.LOOK_REST_BRIGHTNESS, c.LOOK_REF_FRAME_H_PX]).toEqual([150, 0.6, 0.7, 0.55, 504]);
    expect(c.LOOK_REST_BRIGHTNESS).toBeGreaterThan(0);
    expect(c.LOOK_REST_BRIGHTNESS).toBeLessThan(1);
    // The one wide screen budget at 720 px: bar + readout + frame + labels + action row fits.
    expect(LOOK_BAR_PX + LOOK_READOUT_STRIP_PX + c.LOOK_REF_FRAME_H_PX + LOOK_LABEL_STRIP_PX + c.LOOK_ACTION_ROW_PX).toBeLessThanOrEqual(720);
  });

  it('has the stroke-builder limits (skeleton-extensions)', () => {
    expect(c.MIN_STROKE_POINT_DISTANCE).toBe(0.004);
    expect(c.MAX_STROKE_POINTS).toBe(600);
  });

  it('gives every constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    let count = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(Object.keys(c).length);
  });
});

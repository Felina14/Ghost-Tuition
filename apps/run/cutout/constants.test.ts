import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from './constants';

describe('cutter constants (moved from the skeleton, lean-skeleton)', () => {
  it('has the tap-to-cut constants with documented values and ranges (photo-run Req 1.8)', () => {
    expect([c.MASK_PIXEL_THRESHOLD, c.MASK_MIN_COVERAGE, c.MASK_MAX_COVERAGE]).toEqual([0.5, 0.01, 0.85]);
    expect([c.CUT_MAX_SIDE_PX, c.STICKER_MAX_SIDE_PX, c.STICKER_PAD_PX, c.OUTLINE_PX, c.OUTLINE_STEPS]).toEqual([512, 256, 8, 4, 16]);
    expect([c.CROP_FRACTION, c.CROP_RADIUS_FRACTION]).toEqual([0.28, 0.25]);
    expect(c.MASK_MIN_COVERAGE).toBeGreaterThan(0);
    expect(c.MASK_MIN_COVERAGE).toBeLessThan(c.MASK_MAX_COVERAGE);
    expect(c.MASK_MAX_COVERAGE).toBeLessThan(1);
    // The pad must hold the outline, and the ring needs enough steps to leave no gap on a solid edge (2*pi*r/steps < 2 px).
    expect(c.STICKER_PAD_PX).toBeGreaterThanOrEqual(c.OUTLINE_PX);
    expect((2 * Math.PI * c.OUTLINE_PX) / c.OUTLINE_STEPS).toBeLessThan(2);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Tap-to-cut'));
    expect(start).toBeGreaterThanOrEqual(0);
    const next = lines.findIndex((l, i) => i > start && l.startsWith('// '));
    const end = next < 0 ? lines.length : next;
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 60, line).toBe(true);
    }
    expect(count).toBe(15);
  });

  it('has the stricter fallback limits with documented values (photo-run-polish Req 10.5)', () => {
    expect([c.MASK_MAX_BBOX_COVERAGE, c.MASK_MAX_RAGGED_RATIO]).toEqual([0.4, 40]);
    // The box limit sits under the whole-photo limit, and the ragged limit is well above a disc (4*pi).
    expect(c.MASK_MAX_BBOX_COVERAGE).toBeLessThan(c.MASK_MAX_COVERAGE);
    expect(c.MASK_MAX_RAGGED_RATIO).toBeGreaterThan(2 * 4 * Math.PI);
  });

  it('has the mask clean-up constants with documented values and ranges (photo-run-polish Req 9.2, 9.3)', () => {
    expect([c.MASK_SMOOTH_RADIUS_PX, c.MASK_HOLE_FILL_MAX_PX, c.MASK_CLEAN_MAX_PASSES]).toEqual([1, 24, 4]);
    expect(Number.isInteger(c.MASK_SMOOTH_RADIUS_PX) && c.MASK_SMOOTH_RADIUS_PX >= 1).toBe(true);
    // A filled hole stays far smaller than the smallest mask that is kept (MASK_MIN_COVERAGE of a 512 px cut).
    expect(c.MASK_HOLE_FILL_MAX_PX).toBeLessThan(c.MASK_MIN_COVERAGE * c.CUT_MAX_SIDE_PX * c.CUT_MAX_SIDE_PX);
    expect(c.MASK_CLEAN_MAX_PASSES).toBeGreaterThan(1);
  });

  it('keeps the cut size under the photo size limit of the skeleton (1280 px)', () => {
    expect(c.CUT_MAX_SIDE_PX).toBeLessThan(1280);
  });
});

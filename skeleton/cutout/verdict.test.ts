import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MASK_MAX_COVERAGE, MASK_MIN_COVERAGE } from '../constants';
import { maskCoverage, maskVerdict } from './verdict';
import type { MaskStats, MaskVerdict } from './types';

/** Independent reference (R8): explicit interval checks written from Req 1.4 to 1.7, not by calling the implementation. */
function reference(stats: MaskStats | null, min: number, max: number): MaskVerdict {
  if (stats === null) return { kind: 'rounded_crop', reason: 'failure' };
  const c = stats.total === 0 ? 0 : stats.foreground / stats.total;
  if (c < min) return { kind: 'rounded_crop', reason: 'tiny' };
  if (c > max) return { kind: 'rounded_crop', reason: 'whole_photo' };
  return { kind: 'use_mask' };
}

const statsArb = fc.integer({ min: 0, max: 5000 }).chain((total) => fc.integer({ min: 0, max: total }).map((foreground) => ({ foreground, total })));

describe('maskVerdict (R8)', () => {
  it('matches the reference for any stats', () => {
    fc.assert(fc.property(fc.oneof(fc.constant(null), statsArb), (s) => {
      expect(maskVerdict(s)).toEqual(reference(s, MASK_MIN_COVERAGE, MASK_MAX_COVERAGE));
    }));
  });

  it('gives failure for null, tiny below the minimum, whole_photo above the maximum, and the mask in between', () => {
    expect(maskVerdict(null)).toEqual({ kind: 'rounded_crop', reason: 'failure' });
    expect(maskVerdict({ foreground: 0, total: 0 })).toEqual({ kind: 'rounded_crop', reason: 'tiny' });
    expect(maskVerdict({ foreground: 0, total: 1000 })).toEqual({ kind: 'rounded_crop', reason: 'tiny' });
    expect(maskVerdict({ foreground: 1000, total: 1000 })).toEqual({ kind: 'rounded_crop', reason: 'whole_photo' });
    expect(maskVerdict({ foreground: 400, total: 1000 })).toEqual({ kind: 'use_mask' });
  });

  it('keeps a mask exactly at either threshold', () => {
    expect(maskVerdict({ foreground: MASK_MIN_COVERAGE * 10000, total: 10000 })).toEqual({ kind: 'use_mask' });
    expect(maskVerdict({ foreground: MASK_MAX_COVERAGE * 10000, total: 10000 })).toEqual({ kind: 'use_mask' });
  });

  it('is deterministic', () => {
    fc.assert(fc.property(statsArb, (s) => {
      expect(maskVerdict(s)).toEqual(maskVerdict(s));
    }));
  });
});

describe('maskCoverage (R9)', () => {
  it('is foreground over total, within 0..1', () => {
    fc.assert(
      fc.property(statsArb, (s) => {
        const c = maskCoverage(s);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
        expect(c).toBe(s.total === 0 ? 0 : s.foreground / s.total);
      }),
    );
  });
});

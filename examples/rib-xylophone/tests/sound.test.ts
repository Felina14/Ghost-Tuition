// The pitches of the rib bars: P115, app part. The Skeleton's `playTone` is tested in the Skeleton.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { TONE_DUR_MAX_MS, TONE_FREQ_MAX_HZ, TONE_FREQ_MIN_HZ } from '../../../skeleton/index';
import { BAR_COUNT, BAR_FREQS_HZ, BAR_LIT_MS, TONE_MS } from '../constants';

describe('P115: the bar pitches', () => {
  it('are eight, strictly rising from bar 1 to bar 8, and inside the Skeleton\'s range', () => {
    expect(BAR_FREQS_HZ).toHaveLength(BAR_COUNT);
    for (let i = 1; i < BAR_FREQS_HZ.length; i++) expect(BAR_FREQS_HZ[i]).toBeGreaterThan(BAR_FREQS_HZ[i - 1] as number);
    fc.assert(fc.property(fc.integer({ min: 0, max: BAR_COUNT - 1 }), (i) => {
      expect(BAR_FREQS_HZ[i]).toBeGreaterThanOrEqual(TONE_FREQ_MIN_HZ);
      expect(BAR_FREQS_HZ[i]).toBeLessThanOrEqual(TONE_FREQ_MAX_HZ);
      expect(Number.isFinite(BAR_FREQS_HZ[i])).toBe(true);
    }));
  });

  it('ring for less than the Skeleton\'s longest tone, and a lit bar stays lit as long as its tone', () => {
    expect(TONE_MS).toBeLessThanOrEqual(TONE_DUR_MAX_MS);
    expect(BAR_LIT_MS).toBeGreaterThanOrEqual(TONE_MS);
  });
});

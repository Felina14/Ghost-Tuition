import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_BUBBLE_FONTS_PX } from '../../constants';
import { bubbleFit, estimateLines } from './bubbleFit';

describe('estimateLines', () => {
  it('wraps at spaces: an independent greedy reference over random words', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,12}$/), { minLength: 1, maxLength: 40 }), fc.integer({ min: 12, max: 60 }), (words, n) => {
        let lines = 1;
        let used = 0;
        for (const w of words) {
          if (used === 0) used = w.length;
          else if (used + 1 + w.length <= n) used += 1 + w.length;
          else {
            lines += 1;
            used = w.length;
          }
        }
        expect(estimateLines(words.join(' '), n)).toBe(lines);
      }),
    );
  });
});

describe('bubbleFit', () => {
  it('takes the largest font that fits, and a smaller one only when it must', () => {
    expect(bubbleFit('Show 1', 300, 60).fontPx).toBe(22);
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 400 }), fc.integer({ min: 120, max: 600 }), fc.integer({ min: 30, max: 600 }), (text, w, h) => {
        const f = bubbleFit(text, w, h);
        expect(LOOK_BUBBLE_FONTS_PX).toContain(f.fontPx);
        if (f.fits) expect(f.heightPx).toBeLessThanOrEqual(h);
        // No larger font would have fitted.
        for (const bigger of LOOK_BUBBLE_FONTS_PX.filter((x) => x > f.fontPx)) {
          const lines = estimateLines(text, w / (bigger * 0.56));
          expect(Math.ceil(lines * bigger * 1.35)).toBeGreaterThan(h);
        }
      }),
    );
  });
});

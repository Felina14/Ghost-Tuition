import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_BEAD_SLIDE_MS } from '../constants';
import { beadSlide, easeOut } from './slide';

const pos = fc.double({ min: -1000, max: 1000, noNaN: true });

describe('beadSlide (screens-look P12)', () => {
  it('starts at from, ends at to after 150 ms, and is monotonic in between', () => {
    fc.assert(
      fc.property(pos, pos, fc.double({ min: 0, max: LOOK_BEAD_SLIDE_MS, noNaN: true }), fc.double({ min: 0, max: LOOK_BEAD_SLIDE_MS, noNaN: true }), (from, to, t1, t2) => {
        expect(beadSlide(from, to, 0)).toBe(from);
        expect(beadSlide(from, to, LOOK_BEAD_SLIDE_MS)).toBe(to);
        expect(beadSlide(from, to, LOOK_BEAD_SLIDE_MS + 1000)).toBe(to);
        expect(beadSlide(from, to, -5)).toBe(from);
        const [a, b] = t1 <= t2 ? [t1, t2] : [t2, t1];
        const pa = beadSlide(from, to, a);
        const pb = beadSlide(from, to, b);
        const sign = Math.sign(to - from);
        expect((pb - pa) * sign).toBeGreaterThanOrEqual(-1e-9);
        // Always between from and to.
        for (const p of [pa, pb]) {
          expect(p).toBeGreaterThanOrEqual(Math.min(from, to) - 1e-9);
          expect(p).toBeLessThanOrEqual(Math.max(from, to) + 1e-9);
        }
      }),
    );
  });

  it('jumps to the target at once under reduced motion', () => {
    fc.assert(
      fc.property(pos, pos, fc.double({ min: -10, max: 500, noNaN: true }), (from, to, t) => {
        expect(beadSlide(from, to, t, true)).toBe(to);
      }),
    );
  });

  it('eases out between 0 and 1, and the 150 ms constant is the brief\'s', () => {
    expect(LOOK_BEAD_SLIDE_MS).toBe(150);
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5); // fast first, soft at the end
    fc.assert(
      fc.property(fc.double({ min: -2, max: 3, noNaN: true }), (t) => {
        expect(easeOut(t)).toBeGreaterThanOrEqual(0);
        expect(easeOut(t)).toBeLessThanOrEqual(1);
      }),
    );
  });
});

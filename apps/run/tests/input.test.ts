import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isGameKey, moveFromKey, moveFromTap, shareAcross } from '../game/input';

describe('keys (Req 4.1)', () => {
  it('maps the left arrow, A and a to left, and the right arrow, D and d to right', () => {
    for (const k of ['ArrowLeft', 'a', 'A']) expect(moveFromKey(k, false), k).toBe(-1);
    for (const k of ['ArrowRight', 'd', 'D']) expect(moveFromKey(k, false), k).toBe(1);
  });

  it('ignores a held key, so one press moves one lane', () => {
    for (const k of ['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D']) expect(moveFromKey(k, true), k).toBeNull();
  });

  it('ignores every other key', () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (key, repeat) => {
        const known = ['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D'].includes(key);
        if (!known || repeat) expect(moveFromKey(key, repeat)).toBeNull();
        expect(isGameKey(key)).toBe(known);
      }),
    );
    expect(moveFromKey('ArrowUp', false)).toBeNull();
    expect(moveFromKey('w', false)).toBeNull();
    expect(moveFromKey(' ', false)).toBeNull();
  });
});

describe('taps (Req 4.2)', () => {
  it('moves left in the left half and right in the right half, and nothing in the exact middle', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (x) => {
        expect(moveFromTap(x)).toBe(x < 0.5 ? -1 : x > 0.5 ? 1 : null);
      }),
    );
    expect(moveFromTap(0)).toBe(-1);
    expect(moveFromTap(1)).toBe(1);
    expect(moveFromTap(0.5)).toBeNull();
    expect(moveFromTap(NaN)).toBeNull();
    expect(moveFromTap(Infinity)).toBeNull();
  });

  it('turns a click position into a share of the box, clamped, or null for an empty box', () => {
    const box = { left: 10, width: 200 };
    expect(shareAcross(110, box)).toBe(0.5);
    expect(shareAcross(-50, box)).toBe(0);
    expect(shareAcross(5000, box)).toBe(1);
    expect(shareAcross(5, { left: 0, width: 0 })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { referenceMethod, referenceSteps } from './solver.reference';

describe('independent reference classifier (self-check on hand-picked digits, Req 10.7)', () => {
  it('classifies the addition cases', () => {
    expect(referenceMethod('+', 3, 2)).toBe('five-complement'); // +5 -3
    expect(referenceMethod('+', 2, 3)).toBe('five-complement');
    expect(referenceMethod('+', 1, 3)).toBe('direct');
    expect(referenceMethod('+', 5, 3)).toBe('direct');
    expect(referenceMethod('+', 4, 1)).toBe('five-complement');
    expect(referenceMethod('+', 7, 4)).toBe('ten-complement'); // -6 +10
    expect(referenceMethod('+', 7, 6)).toBe('combined'); // -4 is not direct on 7
    expect(referenceMethod('+', 9, 1)).toBe('ten-complement');
    expect(referenceMethod('+', 0, 9)).toBe('direct');
  });
  it('classifies the subtraction cases', () => {
    expect(referenceMethod('-', 5, 1)).toBe('five-complement'); // -5 +4
    expect(referenceMethod('-', 7, 2)).toBe('direct');
    expect(referenceMethod('-', 9, 9)).toBe('direct');
    expect(referenceMethod('-', 0, 1)).toBe('ten-complement'); // borrow, +9
    expect(referenceMethod('-', 3, 4)).toBe('ten-complement'); // borrow, +6 on 3 -> 9? 3+6 = 9 direct? upper+, lower 3->4 toward
    expect(referenceMethod('-', 4, 9)).toBe('combined'); // borrow, +1 on 4 needs the five-complement
  });
  it('lists steps from the highest place, skipping zeros', () => {
    expect(referenceSteps('+', 47, 38).map((s) => s.place)).toEqual([1, 0]);
    expect(referenceSteps('-', 120, 45).map((s) => s.place)).toEqual([1, 0]);
    expect(referenceSteps('+', 5, 100)).toEqual([{ place: 2, method: 'direct' }]);
    expect(referenceSteps('+', 5, 0)).toEqual([]);
  });
});

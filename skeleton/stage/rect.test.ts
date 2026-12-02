import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contains, grow, intersects, type Rect } from './rect';

/** Independent reference: two rectangles overlap unless one lies wholly on one side of the other. */
function refOverlap(a: Rect, b: Rect): boolean {
  const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  return !apart;
}

const rect = fc.record({
  x: fc.integer({ min: -500, max: 500 }),
  y: fc.integer({ min: -500, max: 500 }),
  w: fc.integer({ min: 1, max: 500 }),
  h: fc.integer({ min: 1, max: 500 }),
});

describe('rect helpers (task 1.2)', () => {
  it('intersects matches the reference and is symmetric', () => {
    fc.assert(
      fc.property(rect, rect, (a, b) => {
        expect(intersects(a, b)).toBe(refOverlap(a, b));
        expect(intersects(a, b)).toBe(intersects(b, a));
      }),
    );
  });

  it('a rect never intersects one entirely to its right, even when they touch', () => {
    fc.assert(
      fc.property(rect, rect, fc.integer({ min: 0, max: 100 }), (a, b, gap) => {
        const right: Rect = { ...b, x: a.x + a.w + gap };
        expect(intersects(a, right)).toBe(false);
      }),
    );
  });

  it('grow(r, 0) equals r, and a grown rect contains the original', () => {
    fc.assert(
      fc.property(rect, fc.integer({ min: 0, max: 200 }), (r, k) => {
        expect(grow(r, 0)).toEqual(r);
        expect(contains(grow(r, k), r)).toBe(true);
      }),
    );
  });

  it('a nonempty rect intersects itself; grow reaches a neighbour at the gap', () => {
    fc.assert(
      fc.property(rect, (r) => {
        expect(intersects(r, r)).toBe(true);
        const neighbour: Rect = { x: r.x + r.w + 10, y: r.y, w: r.w, h: r.h };
        expect(intersects(grow(r, 10), neighbour)).toBe(false);
        expect(intersects(grow(r, 11), neighbour)).toBe(true);
      }),
    );
  });

  it('contains is reflexive and rejects a rect that sticks out', () => {
    fc.assert(
      fc.property(rect, (r) => {
        expect(contains(r, r)).toBe(true);
        expect(contains(r, { ...r, w: r.w + 1 })).toBe(false);
      }),
    );
  });
});

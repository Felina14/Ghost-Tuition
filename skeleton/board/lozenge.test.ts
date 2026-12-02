import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_BEAD_H_PX, LOOK_BEAD_W_PX } from '../constants';
import { lozengePath } from './lozenge';

describe('lozengePath (screens-look P7)', () => {
  it('is a flattened hexagon at the brief size, 64 by 40', () => {
    const p = lozengePath(LOOK_BEAD_W_PX, LOOK_BEAD_H_PX);
    expect(p).toHaveLength(6);
    expect(p[0]).toEqual({ x: 0, y: 20 }); // left point at mid height
    expect(p[3]).toEqual({ x: 64, y: 20 }); // right point at mid height
    expect(p[1]?.y).toBe(0);
    expect(p[2]?.y).toBe(0);
    expect(p[4]?.y).toBe(40);
    expect(p[5]?.y).toBe(40);
  });

  it('is symmetric, convex-ordered and inside its box for any size', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 500, noNaN: true }), fc.double({ min: 1, max: 500, noNaN: true }), (w, h) => {
        const p = lozengePath(w, h);
        expect(p).toHaveLength(6);
        for (const q of p) {
          expect(q.x).toBeGreaterThanOrEqual(0);
          expect(q.x).toBeLessThanOrEqual(w);
          expect(q.y).toBeGreaterThanOrEqual(0);
          expect(q.y).toBeLessThanOrEqual(h);
        }
        // Left to right mirror: point i and its mirror partner (3 - i mod 6) have x summing to w and the same y.
        for (let i = 0; i < 6; i++) {
          const m = p[(9 - i) % 6] as { x: number; y: number };
          const q = p[i] as { x: number; y: number };
          expect(q.x + m.x).toBeCloseTo(w, 6);
          expect(q.y).toBeCloseTo(m.y, 6);
        }
        // Top to bottom mirror: top-left with bottom-left, top-right with bottom-right.
        expect((p[1] as { y: number }).y + (p[5] as { y: number }).y).toBeCloseTo(h, 6);
        expect((p[2] as { y: number }).y + (p[4] as { y: number }).y).toBeCloseTo(h, 6);
        // Flattened: the flat top is shorter than the full width and the side points are at mid height.
        expect((p[0] as { y: number }).y).toBeCloseTo(h / 2, 6);
        expect((p[3] as { y: number }).y).toBeCloseTo(h / 2, 6);
        expect((p[2] as { x: number }).x - (p[1] as { x: number }).x).toBeLessThan(w);
      }),
    );
  });
});

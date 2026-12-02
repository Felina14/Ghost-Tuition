import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { eyeShift, headAngle, isNear } from './bonesPlay';

/** The brief and requirements, written as literals: head turn 15 degrees, wave within 160 px, pupil shift 4 px. */
const MAX_DEG = 15;
const WAVE_PX = 160;
const MAX_EYE_PX = 4;
const anyNumber = fc.oneof(fc.double({ min: -1e6, max: 1e6, noNaN: true }), fc.constantFrom(NaN, Infinity, -Infinity));
const point = fc.record({ x: anyNumber, y: anyNumber });
const finitePoint = fc.record({ x: fc.double({ min: -3000, max: 3000, noNaN: true }), y: fc.double({ min: -3000, max: 3000, noNaN: true }) });

describe('Bones follows and waves (P10)', () => {
  it('head angle is within ±15 degrees for any pointer and turns toward it', () => {
    fc.assert(
      fc.property(point, point, (p, c) => {
        const a = headAngle(p, c);
        expect(Number.isFinite(a)).toBe(true);
        expect(Math.abs(a)).toBeLessThanOrEqual(MAX_DEG);
      }),
    );
    fc.assert(
      fc.property(finitePoint, finitePoint, (p, c) => {
        const a = headAngle(p, c);
        if (p.x > c.x) expect(a).toBeGreaterThanOrEqual(0);
        if (p.x < c.x) expect(a).toBeLessThanOrEqual(0);
      }),
    );
    expect(headAngle({ x: 1e6, y: 0 }, { x: 0, y: 0 })).toBe(MAX_DEG);
    expect(headAngle({ x: 5, y: 5 }, { x: 5, y: 9 })).toBe(0);
  });

  it('eye shift is never longer than 4 px and points at the pointer', () => {
    fc.assert(
      fc.property(point, point, (p, c) => {
        const s = eyeShift(p, c);
        expect(Math.hypot(s.x, s.y)).toBeLessThanOrEqual(MAX_EYE_PX + 1e-9);
      }),
    );
    fc.assert(
      fc.property(finitePoint, finitePoint, (p, c) => {
        const s = eyeShift(p, c);
        // Independent reference: same sign as the direction to the pointer.
        if (p.x > c.x) expect(s.x).toBeGreaterThanOrEqual(0);
        if (p.x < c.x) expect(s.x).toBeLessThanOrEqual(0);
        if (p.y > c.y) expect(s.y).toBeGreaterThanOrEqual(0);
        if (p.y < c.y) expect(s.y).toBeLessThanOrEqual(0);
      }),
    );
  });

  it('isNear is true under 160 px and false from 160 px (Euclidean distance)', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (p, c) => {
        const d = Math.sqrt((p.x - c.x) ** 2 + (p.y - c.y) ** 2);
        // Skip the floating-point seam right at the edge; the edge itself is checked below.
        if (Math.abs(d - WAVE_PX) < 1e-6) return;
        expect(isNear(p, c)).toBe(d < WAVE_PX);
      }),
    );
    expect(isNear({ x: 159.9, y: 0 }, { x: 0, y: 0 })).toBe(true);
    expect(isNear({ x: 160, y: 0 }, { x: 0, y: 0 })).toBe(false);
    expect(isNear({ x: NaN, y: 0 }, { x: 0, y: 0 })).toBe(false);
  });
});

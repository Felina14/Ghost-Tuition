import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fleeStep, respawnPosition } from './ghostsPlay';
import type { Rect } from '../stage/rect';

/** Requirements: flee within 120 px; ghost 48 px square (the ambient size range is 40 to 56); keep-out margin 16 px. */
const RANGE = 120;
const SIZE = 48;
const MARGIN = 16;
const EPS = 1e-6;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
const pt = fc.record({ x: fc.double({ min: 0, max: 1280, noNaN: true }), y: fc.double({ min: 0, max: 720, noNaN: true }) });
const rect = fc.record({ x: fc.double({ min: 0, max: 1100, noNaN: true }), y: fc.double({ min: 0, max: 600, noNaN: true }), w: fc.double({ min: 10, max: 500, noNaN: true }), h: fc.double({ min: 10, max: 400, noNaN: true }) });
const BOUNDS: Rect = { x: 0, y: 0, w: 1280, h: 720 };
/** Independent reference: do two rectangles overlap by more than a rounding error? */
function overlaps(a: Rect, b: Rect): boolean {
  return a.x + a.w > b.x + EPS && b.x + b.w > a.x + EPS && a.y + a.h > b.y + EPS && b.y + b.h > a.y + EPS;
}
/** A seeded random in [0, 1), so a failing case replays. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('ghost flee (P13)', () => {
  it('moves away when the pointer is within 120 px and stays put otherwise', () => {
    fc.assert(
      fc.property(pt, pt, fc.double({ min: 1, max: 100, noNaN: true }), (ghost, pointer, dt) => {
        const next = fleeStep(ghost, pointer, dt);
        const before = dist(ghost, pointer);
        // dt >= 1 ms at 90 px/s is at least 0.09 px of real movement along the away direction.
        if (before < RANGE) expect(dist(next, pointer)).toBeGreaterThan(before + 0.05);
        else expect(next).toEqual(ghost);
      }),
    );
  });

  it('a ghost strictly inside the range gets strictly farther, and no pointer means no move', () => {
    expect(dist(fleeStep({ x: 100, y: 100 }, { x: 150, y: 100 }, 100), { x: 150, y: 100 })).toBeGreaterThan(50);
    expect(dist(fleeStep({ x: 100, y: 100 }, { x: 100, y: 100 }, 100), { x: 100, y: 100 })).toBeGreaterThan(0);
    expect(fleeStep({ x: 1, y: 2 }, null, 100)).toEqual({ x: 1, y: 2 });
    expect(fleeStep({ x: 1, y: 2 }, { x: 1, y: 3 }, 0)).toEqual({ x: 1, y: 2 });
    expect(fleeStep({ x: 1, y: 2 }, { x: NaN, y: 3 }, 50)).toEqual({ x: 1, y: 2 });
  });
});

describe('ghost respawn (P15)', () => {
  it('is never inside a keep-out rectangle (with margin), is inside the bounds, and differs from the old spot', () => {
    fc.assert(
      fc.property(fc.array(rect, { maxLength: 6 }), pt, fc.integer({ min: 0, max: 2 ** 31 }), (keepOut, avoid, seed) => {
        const p = respawnPosition(keepOut, BOUNDS, lcg(seed), avoid, SIZE);
        if (p === null) return;
        const box: Rect = { x: p.x, y: p.y, w: SIZE, h: SIZE };
        expect(box.x).toBeGreaterThanOrEqual(BOUNDS.x - EPS);
        expect(box.y).toBeGreaterThanOrEqual(BOUNDS.y - EPS);
        expect(box.x + SIZE).toBeLessThanOrEqual(BOUNDS.x + BOUNDS.w + EPS);
        expect(box.y + SIZE).toBeLessThanOrEqual(BOUNDS.y + BOUNDS.h + EPS);
        expect(p.x === avoid.x && p.y === avoid.y).toBe(false);
        for (const k of keepOut) expect(overlaps(box, { x: k.x - MARGIN, y: k.y - MARGIN, w: k.w + 2 * MARGIN, h: k.h + 2 * MARGIN })).toBe(false);
      }),
    );
  });

  it('always finds a spot when nothing is in the way, and skips (null) when everything is blocked', () => {
    fc.assert(
      fc.property(pt, fc.integer({ min: 0, max: 2 ** 31 }), (avoid, seed) => {
        expect(respawnPosition([], BOUNDS, lcg(seed), avoid, SIZE)).not.toBeNull();
      }),
    );
    expect(respawnPosition([BOUNDS], BOUNDS, lcg(1), { x: 0, y: 0 }, SIZE)).toBeNull();
  });

  it('falls back to a free corner when random spots are all blocked', () => {
    // The middle is blocked, the random source always lands in the middle, a corner is free.
    const middle: Rect = { x: 100, y: 100, w: 1080, h: 520 };
    const p = respawnPosition([middle], BOUNDS, () => 0.5, { x: -1, y: -1 }, SIZE);
    expect(p).toEqual({ x: 0, y: 0 });
  });
});

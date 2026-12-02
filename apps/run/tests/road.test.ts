import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LANE_SPREAD, PERSPECTIVE_K, PLAYER_Y_FRACTION, VANISH_Y_FRACTION } from '../draw/constants';
import { coverRect } from '../draw/cover';
import { horizonY, laneX, playerY, projectScale, projectY, roadEdges, stickerHeight } from '../draw/road';
import { ROAD_DEPTH } from '../game/constants';

const depth = fc.double({ min: 0, max: 100, noNaN: true });

describe('road projection at known values (Req 4.4)', () => {
  it('is full size at the player and about one fifth at the far end of the road', () => {
    expect(projectScale(0)).toBe(1);
    expect(projectScale(ROAD_DEPTH)).toBeCloseTo(1 / (1 + PERSPECTIVE_K * ROAD_DEPTH), 12);
    expect(projectScale(ROAD_DEPTH)).toBeCloseTo(0.1923, 3);
  });

  it('puts things on the player line at depth 0 and towards the horizon as they go away', () => {
    expect(projectY(0, 480)).toBeCloseTo(480 * PLAYER_Y_FRACTION, 9);
    expect(horizonY(480)).toBeCloseTo(480 * VANISH_Y_FRACTION, 9);
    expect(projectY(1e9, 480)).toBeCloseTo(horizonY(480), 3);
    expect(playerY(480)).toBeGreaterThan(horizonY(480));
  });

  it('puts lane 0 in the middle, lane 1 a lane-spread to the right at the player, and the road edge half a lane beyond', () => {
    expect(laneX(0, 5, 640)).toBe(320);
    expect(laneX(1, 0, 640)).toBeCloseTo(320 + LANE_SPREAD * 640, 9);
    expect(laneX(-1, 0, 640)).toBeCloseTo(320 - LANE_SPREAD * 640, 9);
    const e = roadEdges(0, 640);
    expect(e.right).toBeCloseTo(320 + 1.5 * LANE_SPREAD * 640, 9);
    expect(e.left).toBeCloseTo(320 - 1.5 * LANE_SPREAD * 640, 9);
  });

  it('draws a sticker at the full sticker height at the player', () => {
    expect(stickerHeight(0, 480)).toBeCloseTo(0.26 * 480, 9);
    expect(stickerHeight(ROAD_DEPTH, 480)).toBeLessThan(stickerHeight(0, 480) / 4);
  });
});

describe('road projection properties', () => {
  it('shrinks with depth: scale is in (0, 1] and never grows as depth grows', () => {
    fc.assert(
      fc.property(depth, depth, (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(projectScale(lo)).toBeGreaterThanOrEqual(projectScale(hi));
        expect(projectScale(hi)).toBeGreaterThan(0);
        expect(projectScale(lo)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('keeps every point between the horizon and the player line, higher up the further away it is', () => {
    fc.assert(
      fc.property(depth, depth, fc.integer({ min: 100, max: 2000 }), (a, b, h) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(projectY(hi, h)).toBeLessThanOrEqual(projectY(lo, h) + 1e-9);
        expect(projectY(lo, h)).toBeLessThanOrEqual(playerY(h) + 1e-9);
        expect(projectY(hi, h)).toBeGreaterThanOrEqual(horizonY(h) - 1e-9);
      }),
    );
  });

  it('is mirror symmetric about the middle and keeps the left lane left of the middle lane left of the right lane', () => {
    fc.assert(
      fc.property(depth, fc.integer({ min: 100, max: 3000 }), fc.constantFrom(-1, 0, 1), (z, w, lane) => {
        expect(laneX(lane, z, w) + laneX(-lane, z, w)).toBeCloseTo(w, 6);
        expect(laneX(-1, z, w)).toBeLessThan(laneX(0, z, w));
        expect(laneX(0, z, w)).toBeLessThan(laneX(1, z, w));
      }),
    );
  });
});

describe('coverRect', () => {
  const dim = fc.integer({ min: 1, max: 4000 });
  it('crops inside the image to the shape of the box, using the whole of one side', () => {
    fc.assert(
      fc.property(dim, dim, dim, dim, (iw, ih, w, h) => {
        const c = coverRect(iw, ih, w, h);
        expect(c.sx).toBeGreaterThanOrEqual(-1e-9);
        expect(c.sy).toBeGreaterThanOrEqual(-1e-9);
        expect(c.sx + c.sw).toBeLessThanOrEqual(iw + 1e-6);
        expect(c.sy + c.sh).toBeLessThanOrEqual(ih + 1e-6);
        expect(c.sw / c.sh).toBeCloseTo(w / h, 6);
        expect(Math.abs(c.sw - iw) < 1e-6 || Math.abs(c.sh - ih) < 1e-6).toBe(true);
      }),
    );
  });

  it('crops the sides of a wide photo and the top and bottom of a tall one, from the middle', () => {
    expect(coverRect(400, 100, 100, 100)).toEqual({ sx: 150, sy: 0, sw: 100, sh: 100 });
    expect(coverRect(100, 400, 100, 100)).toEqual({ sx: 0, sy: 150, sw: 100, sh: 100 });
    expect(coverRect(100, 100, 50, 50)).toEqual({ sx: 0, sy: 0, sw: 100, sh: 100 });
  });

  it('does not divide by zero for empty sizes', () => {
    expect(coverRect(0, 0, 10, 10)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
    expect(coverRect(10, 10, 0, 0)).toEqual({ sx: 0, sy: 0, sw: 10, sh: 10 });
  });
});

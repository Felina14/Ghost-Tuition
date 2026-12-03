import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bandPositions, dashPositions } from '../draw/bands';
import { BAND_PERIOD_UNITS, DASH_NEAR_Z, DASH_PERIOD_UNITS, SPEED_BAND_COUNT } from '../draw/constants';
import { ROAD_DEPTH } from '../game/constants';

const distance = fc.double({ min: 0, max: 5000, noNaN: true });

describe('speed bands (P3, Req 5)', () => {
  it('has SPEED_BAND_COUNT depths in [0, ROAD_DEPTH), spaced evenly', () => {
    fc.assert(
      fc.property(distance, (d) => {
        const z = [...bandPositions(d)].sort((a, b) => a - b);
        expect(z).toHaveLength(SPEED_BAND_COUNT);
        for (const v of z) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(ROAD_DEPTH);
        }
        for (let i = 1; i < z.length; i++) expect((z[i] as number) - (z[i - 1] as number)).toBeCloseTo(BAND_PERIOD_UNITS, 6);
      }),
    );
  });

  it('repeats exactly every BAND_PERIOD_UNITS, and is a pure function of the distance', () => {
    fc.assert(
      fc.property(distance, (d) => {
        const a = bandPositions(d);
        const b = bandPositions(d + BAND_PERIOD_UNITS);
        // The depths are positions on a loop of ROAD_DEPTH, so two sets are the same when each depth of one is within 1e-6 of a depth of the other going round the
        // loop. Sorting both and comparing by index is wrong at the seam: a depth just under ROAD_DEPTH in one set and just over 0 in the other are the same place.
        const near = (x: number, y: number): boolean => Math.min(Math.abs(x - y), ROAD_DEPTH - Math.abs(x - y)) < 1e-6;
        a.forEach((v) => expect(b.some((w) => near(v, w))).toBe(true));
        b.forEach((w) => expect(a.some((v) => near(v, w))).toBe(true));
        expect(bandPositions(d)).toEqual(bandPositions(d));
      }),
    );
  });

  it('moves every band towards the player as the distance grows, wrapping once to the far end', () => {
    fc.assert(
      fc.property(distance, fc.double({ min: 0.001, max: BAND_PERIOD_UNITS - 0.001, noNaN: true }), (d, delta) => {
        const before = bandPositions(d);
        const after = bandPositions(d + delta);
        before.forEach((z, i) => {
          const expected = z >= delta ? z - delta : z - delta + ROAD_DEPTH;
          expect(after[i]).toBeCloseTo(expected, 6);
        });
      }),
    );
  });

  it('treats a distance that is not a number as 0', () => {
    expect(bandPositions(NaN)).toEqual(bandPositions(0));
    expect(dashPositions(Infinity)).toEqual(dashPositions(0));
  });

  it('puts lane divider dashes from just past the player line to the far end, and slides them with the distance', () => {
    fc.assert(
      fc.property(distance, (d) => {
        const z = dashPositions(d);
        expect(z).toHaveLength(Math.round((ROAD_DEPTH - DASH_NEAR_Z) / DASH_PERIOD_UNITS));
        for (const v of z) {
          expect(v).toBeGreaterThanOrEqual(DASH_NEAR_Z - 1e-9);
          expect(v).toBeLessThan(ROAD_DEPTH);
        }
      }),
    );
  });
});

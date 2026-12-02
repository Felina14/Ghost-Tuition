import { ROAD_DEPTH } from '../game/constants';
import { DASH_NEAR_Z, DASH_PERIOD_UNITS, SPEED_BAND_COUNT } from './constants';

const wrap = (v: number, period: number): number => ((v % period) + period) % period;

/**
 * The depths of the speed bands, in road units from the player. They are spaced evenly over [0, ROAD_DEPTH) and slide towards
 * the player one unit per unit run, wrapping to the far end. A pure function of `distance`, and the pattern repeats exactly every
 * BAND_PERIOD_UNITS. A distance that is not a number is 0.
 */
export function bandPositions(distance: number, count: number = SPEED_BAND_COUNT): readonly number[] {
  const d = Number.isFinite(distance) ? distance : 0;
  const period = ROAD_DEPTH / count;
  return Array.from({ length: count }, (_, i) => wrap(i * period - d, ROAD_DEPTH));
}

/** The depths where lane divider dashes start: nine dashes over DASH_NEAR_Z up to ROAD_DEPTH, sliding with `distance` like the bands. */
export function dashPositions(distance: number): readonly number[] {
  const d = Number.isFinite(distance) ? distance : 0;
  const cycle = ROAD_DEPTH - DASH_NEAR_Z;
  const count = Math.round(cycle / DASH_PERIOD_UNITS);
  return Array.from({ length: count }, (_, i) => DASH_NEAR_Z + wrap(i * DASH_PERIOD_UNITS - d, cycle));
}

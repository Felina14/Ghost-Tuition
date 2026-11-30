// Board and camera geometry (design.md "Geometry", Req 3.4, 5.2). Pure. The board half is the Skeleton's counter-board layout, so the
// drawing and the touch hit test have one source; this file keeps the names the App uses (rods and beads) and the camera half.
// All board coordinates are canvas-relative width units on a square board. Rod 0 is the rightmost rod on the board.
import { columnAtX, columnCenterX, counterAt, lowerCounterY, upperCounterY, zoneAt, zoneIndexAtRawX } from '../../skeleton/index';
import { AIR_ZONE_FROM, AIR_ZONE_TO, BEAM_Y_AIR } from './constants';
import type { Bead, BeadState, RodIndex } from './types';

/** Rods on the soroban. */
const RODS = 3;

/** A bead on the board: the rod, the kind, and its place counted from the beam (the upper bead is 1; lower beads are 1 to 4). */
export interface BeadHit {
  readonly rod: RodIndex;
  readonly bead: Bead;
  readonly index: number;
}

/** Rod under a board x (0 to 1, learner's view). Rod 0 is the rightmost third. Values outside 0..1 are clamped to the nearest rod. */
export function rodAtBoardX(x: number): RodIndex {
  return columnAtX(RODS, x) as RodIndex;
}

/** Board x of the centre of a rod column. */
export function rodCenterX(rod: RodIndex): number {
  return columnCenterX(RODS, rod);
}

/** Centre y of the upper bead: next to the beam when set, one and a half bead heights higher when away. */
export function upperBeadY(set: boolean): number {
  return upperCounterY(set);
}

/** Centre y of lower bead `k` (1 to 4, counted from the beam): just below the beam when raised, at the bottom of the rod when away. */
export function lowerBeadY(k: number, raised: boolean): number {
  return lowerCounterY(k, raised);
}

/**
 * The bead under a board point, or null: the Skeleton's `counterAt` for the three rods, with the App's names. The nearest bead in the rod
 * that holds the point and within half a bead height; a tie goes to the first in the order upper bead, then lower beads from the beam.
 */
export function beadAt(state: BeadState, x: number, y: number): BeadHit | null {
  const hit = counterAt(state, x, y);
  return hit === null ? null : { rod: hit.column as RodIndex, bead: hit.counter as Bead, index: hit.index };
}

/**
 * Air_Zone of a Raw_Frame x (0 to 1 of the unmirrored camera image). The learner's anatomical right is the left of that image, so
 * rod 0 (ones, the learner's right) is the image-left third. The preview mirror is a drawing choice and is never an input here. `null` within the border of a zone edge.
 */
export function rodAtRawX(x: number): RodIndex | null {
  // The Skeleton's convention decides (zone 0 is the learner's right). A point near the edge between two zones is undecided: no rod, never a mistake.
  return zoneIndexAtRawX(x, RODS) as RodIndex | null;
}

/**
 * The rod under a raw point: the zone at x, and only inside the vertical range of the zone guide (`AIR_ZONE_FROM` to `AIR_ZONE_TO`), so what is drawn is what is
 * judged. `null` outside the range or within the border of a zone edge: no rod, no event, never a mistake.
 */
export function rodAtRaw(x: number, y: number): RodIndex | null {
  return zoneAt(x, y, { bands: RODS, from: AIR_ZONE_FROM, to: AIR_ZONE_TO }) as RodIndex | null;
}

/** True for a Raw_Frame y above the beam line (smaller y is higher up): the region of the upper bead. */
export function isUpperRegionRaw(y: number): boolean {
  return y < BEAM_Y_AIR;
}

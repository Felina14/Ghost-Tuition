// Board and camera geometry (design.md "Geometry", Req 3.4, 5.2). Pure. All board coordinates are canvas-relative width units
// on a square board, so touch strokes (width units) and the drawing agree. Rod 0 is the rightmost rod on the board.
import { BEAD_H, BEAM_Y, BEAM_Y_AIR } from './constants';
import type { Bead, BeadState, RodIndex } from './types';

/** Width of one rod column on the board. */
export const ROD_WIDTH = 1 / 3;
/** Where an unmirrored camera image splits into the three Air_Zones. */
const ZONE_EDGE_1 = 1 / 3;
const ZONE_EDGE_2 = 2 / 3;

/** A bead on the board: the rod, the kind, and its place counted from the beam (the upper bead is 1; lower beads are 1 to 4). */
export interface BeadHit {
  readonly rod: RodIndex;
  readonly bead: Bead;
  readonly index: number;
}

/** Rod under a board x (0 to 1, learner's view). Rod 0 is the rightmost third. Values outside 0..1 are clamped to the nearest rod. */
export function rodAtBoardX(x: number): RodIndex {
  const col = Math.min(2, Math.max(0, Math.floor(x * 3)));
  return (2 - col) as RodIndex;
}

/** Board x of the centre of a rod column. */
export function rodCenterX(rod: RodIndex): number {
  return (2 - rod + 0.5) / 3;
}

/** Centre y of the upper bead: next to the beam when set, one and a half bead heights higher when away. */
export function upperBeadY(set: boolean): number {
  return set ? BEAM_Y - BEAD_H / 2 : BEAM_Y - 2 * BEAD_H;
}

/** Centre y of lower bead `k` (1 to 4, counted from the beam): just below the beam when raised, at the bottom of the rod when away. */
export function lowerBeadY(k: number, raised: boolean): number {
  return raised ? BEAM_Y + BEAD_H * (k - 0.5) : 1 - BEAD_H * (4.5 - k);
}

/**
 * The bead under a board point, or null. The nearest bead whose centre is inside the rod column horizontally and within
 * `BEAD_H / 2` vertically; a tie goes to the first in the order rod 0..2, upper bead, then lower beads from the beam.
 */
export function beadAt(state: BeadState, x: number, y: number): BeadHit | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1) return null;
  const rod = rodAtBoardX(x);
  if (Math.abs(x - rodCenterX(rod)) > ROD_WIDTH / 2) return null;
  const r = state[rod];
  let best: BeadHit | null = null;
  let bestDist = Infinity;
  const consider = (hit: BeadHit, cy: number): void => {
    const d = Math.abs(y - cy);
    if (d <= BEAD_H / 2 && d < bestDist) {
      best = hit;
      bestDist = d;
    }
  };
  consider({ rod, bead: 'upper', index: 1 }, upperBeadY(r.upper === 1));
  for (let k = 1; k <= 4; k++) consider({ rod, bead: 'lower', index: k }, lowerBeadY(k, k <= r.lower));
  return best;
}

/**
 * Air_Zone of a Raw_Frame x (0 to 1 of the unmirrored camera image). The learner's anatomical right is the left of that image, so
 * rod 0 (ones, the learner's right) is the image-left third. The preview mirror is a drawing choice and is never an input here.
 */
export function rodAtRawX(x: number): RodIndex {
  if (x < ZONE_EDGE_1) return 0;
  if (x < ZONE_EDGE_2) return 1;
  return 2;
}

/** True for a Raw_Frame y above the beam line (smaller y is higher up): the region of the upper bead. */
export function isUpperRegionRaw(y: number): boolean {
  return y < BEAM_Y_AIR;
}

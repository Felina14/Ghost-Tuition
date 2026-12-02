import { TREASURE_CHANCE } from './constants';
import { monstersPerRow } from './levels';
import { nextDraw } from './rng';
import type { Cell, Lane, Row, RunLevel, RunState } from './types';

type Cells = readonly [Cell, Cell, Cell];

/**
 * The safety guard (Req 3.3): a row with three monsters becomes a row with two, so a safe lane always exists. The last
 * monster is the one removed. Any other row is returned unchanged.
 */
export function limitMonsters(cells: Cells): Cells {
  return cells.every((c) => c === 'monster') ? [cells[0], cells[1], 'empty'] : cells;
}

/**
 * Builds one row from the seeded generator. It places `monstersPerRow(level)` monsters in distinct lanes, then, with
 * probability TREASURE_CHANCE, a treasure in a lane that has no monster. It always draws the same number of values, so
 * the generator state after a spawn does not depend on the outcome.
 */
export function spawnRow(rngState: number, level: RunLevel, id: number, z: number): { readonly row: Row; readonly rngState: number } {
  const cells: Cell[] = ['empty', 'empty', 'empty'];
  const free = [0, 1, 2];
  let state = rngState;
  const take = (): number => {
    const d = nextDraw(state);
    state = d.state;
    return d.value;
  };
  const monsters = monstersPerRow(level);
  for (let m = 0; m < monsters; m++) {
    const at = Math.min(free.length - 1, Math.floor(take() * free.length));
    cells[free.splice(at, 1)[0] as number] = 'monster';
  }
  const wantTreasure = take() < TREASURE_CHANCE;
  const slot = Math.min(free.length - 1, Math.floor(take() * free.length));
  if (wantTreasure && free.length > 0) cells[free[slot] as number] = 'treasure';
  return { row: { id, z, cells: limitMonsters([cells[0] as Cell, cells[1] as Cell, cells[2] as Cell]) }, rngState: state };
}

/** The lowest-index lane (leftmost) that holds no monster. A row from `spawnRow` always has one. */
export function safeLane(row: Row): Lane {
  const i = row.cells.findIndex((c) => c !== 'monster');
  return ((i < 0 ? 1 : i) - 1) as Lane;
}

/** The row closest to the player that has not reached them yet, or null. */
export function nextRowOfState(state: RunState): Row | null {
  let best: Row | null = null;
  for (const r of state.rows) if (best === null || r.z < best.z) best = r;
  return best;
}

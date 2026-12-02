import { BASE_SPEED_FAST, BASE_SPEED_SLOW } from './constants';
import type { RunLevel } from './types';

export const RUN_LEVELS: readonly RunLevel[] = ['L1', 'L2', 'L3', 'L4'];

/** Monsters in one row: 1 at levels 1 to 3, 2 at level 4. Never 3, so every row keeps a safe lane (Req 3.3, 5.3). */
export function monstersPerRow(level: RunLevel): 1 | 2 {
  return level === 'L4' ? 2 : 1;
}

/** Starting speed of a level: slow for levels 1 to 3, fast for level 4. */
export function baseSpeed(level: RunLevel): number {
  return level === 'L4' ? BASE_SPEED_FAST : BASE_SPEED_SLOW;
}

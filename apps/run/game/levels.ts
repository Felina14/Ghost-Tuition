import { SPEED_L1, SPEED_L2, SPEED_L3, SPEED_L4 } from './constants';
import type { RunLevel } from './types';

export const RUN_LEVELS: readonly RunLevel[] = ['L1', 'L2', 'L3', 'L4'];

/** Monsters in one row: 1 at levels 1 to 3, 2 at level 4. Never 3, so every row keeps a safe lane (Req 3.3, 5.3). */
export function monstersPerRow(level: RunLevel): 1 | 2 {
  return LEVEL_SETTINGS[level].monsters;
}

/** Starting speed of a level; it rises strictly from level 1 to level 4. */
export function baseSpeed(level: RunLevel): number {
  return LEVEL_SETTINGS[level].speed;
}

/** How much help the arrow gives: a glowing arrow, a faint arrow, or none at all. */
export type GuideKind = 'glowing' | 'faint' | 'none';

/** What each level changes (Req 5.3): the arrow, the speed and the monsters per row. Speed rises strictly from level 1 to level 4, and level 4 has two monsters. */
export const LEVEL_SETTINGS: Readonly<Record<RunLevel, { readonly guide: GuideKind; readonly speed: number; readonly monsters: 1 | 2 }>> = {
  L1: { guide: 'glowing', speed: SPEED_L1, monsters: 1 },
  L2: { guide: 'faint', speed: SPEED_L2, monsters: 1 },
  L3: { guide: 'none', speed: SPEED_L3, monsters: 1 },
  L4: { guide: 'none', speed: SPEED_L4, monsters: 2 },
};

/** The arrow of a level. */
export function guideOf(level: RunLevel): GuideKind {
  return LEVEL_SETTINGS[level].guide;
}

/** The level a support-level name stands for. The manifest names them `L1` to `L4`; anything else is the first level. */
export function runLevelOf(name: string): RunLevel {
  return (RUN_LEVELS as readonly string[]).includes(name) ? (name as RunLevel) : 'L1';
}

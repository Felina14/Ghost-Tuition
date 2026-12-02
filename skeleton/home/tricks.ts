import { HOME_TRICK_LINE_MAX_WORDS } from '../constants';
import { TRICK_LINES as HOME_TRICK_LINES } from './copy';

export type Trick = 'spin' | 'collapse' | 'juggle' | 'hat';

/** The four tricks of Bones (the brief): head spins round, falls into a pile and rebuilds, juggles his skull, tips a hat. */
export const TRICKS: readonly Trick[] = ['spin', 'collapse', 'juggle', 'hat'];

/** Short, friendly lines, one set per trick: they are kept with the other Home copy. */
export const TRICK_LINES: Readonly<Record<Trick, readonly string[]>> = HOME_TRICK_LINES;

/** A random value as an index below `n`. A bad or out-of-range value falls back to 0 or the last index. */
function indexOf(random: () => number, n: number): number {
  const r = random();
  if (!Number.isFinite(r)) return 0;
  return Math.min(n - 1, Math.max(0, Math.floor(r * n)));
}

/** Pure given `random`. Chooses one of the four tricks. */
export function pickTrick(random: () => number): Trick {
  return TRICKS[indexOf(random, TRICKS.length)] as Trick;
}

/** Pure given `random`. One short line for the trick. */
export function trickLine(trick: Trick, random: () => number): string {
  const lines = TRICK_LINES[trick];
  return lines[indexOf(random, lines.length)] as string;
}

/** Words in a line, for the limit. */
export function wordCount(line: string): number {
  return line.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export const TRICK_LINE_MAX_WORDS = HOME_TRICK_LINE_MAX_WORDS;

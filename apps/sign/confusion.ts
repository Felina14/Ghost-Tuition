// The confusion check (design.md "Confusion check", Req 14.1 to 14.8): which signs look too alike to the Checker? Advice for the author, never a change.
// Pure: it compares every take of every sign with every take of every other sign on the movement of the wrists and elbows, using the Skeleton's
// `takeDistances` (the symmetric mean of the two comparison directions), and reports the pairs whose closest takes the Checker could not tell apart.
import { takeDistances } from '../../skeleton/index';
import { CONFUSION_CLOSE_DISTANCE, CONFUSION_MAX_DISTANCE, MIN_TAKES } from './constants';
import { movementParts } from './features';
import type { Take } from './types';

export interface SignTakes {
  readonly id: string;
  readonly takes: readonly Take[];
}

export type ConfusionLevel = 'confusable' | 'close';

export interface ConfusionPair {
  /** `a` sorts before `b` by id. */
  readonly a: string;
  readonly b: string;
  /** The two takes, one of each sign, that are closest, and their distance. */
  readonly takeA: string;
  readonly takeB: string;
  readonly distance: number;
  /** `confusable`: at or below CONFUSION_MAX_DISTANCE, so the Checker could accept one sign as the other. `close`: at or below CONFUSION_CLOSE_DISTANCE. */
  readonly level: ConfusionLevel;
}

export interface ConfusionReport {
  /** Pairs of signs at or below CONFUSION_CLOSE_DISTANCE, sorted by distance, then by the two ids. A sign never pairs with itself, and each pair appears once. */
  readonly pairs: readonly ConfusionPair[];
  /** For each sign that was compared: the largest distance between two of its own takes, or null when no two of its takes could be compared. */
  readonly spreads: Readonly<Record<string, number | null>>;
  /** Signs with fewer than MIN_TAKES takes: not compared, sorted by id. */
  readonly notEnoughTakes: readonly string[];
  /** How many pairs of signs were compared, and how many take pairs gave no distance and were left out. */
  readonly compared: number;
  readonly skipped: number;
  /** Always the same text: what the numbers can and cannot say. */
  readonly note: string;
}

export const CONFUSION_NOTE =
  'This is advice, not a verdict. Distances are on the movement of the wrists and elbows only, so two signs that differ only in handshape or face can be reported as confusable here although the Checker tells them apart. It changes nothing: Felina and a signer choose the vocabulary.';

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Compares the takes of every sign with the takes of every other sign (Req 14.1). A sign with fewer than MIN_TAKES takes is listed and not compared (Req 14.6).
 * For each pair of signs the smallest take-to-take distance is kept with its two take ids (the first on a tie, by take id); a pair at or below
 * CONFUSION_MAX_DISTANCE is `confusable` and at or below CONFUSION_CLOSE_DISTANCE is `close`. The movement parts are those of a two-handed sign (both wrists and
 * elbows), so a sign made with one hand and one made with two differ. The result does not depend on the order of the signs or of their takes.
 */
export function confusionReport(signs: readonly SignTakes[]): ConfusionReport {
  const eligible = signs.filter((s) => s.takes.length >= MIN_TAKES);
  const matrix = takeDistances(
    eligible.map((s) => ({ id: s.id, takes: s.takes.map((t) => ({ key: t.id, frames: t.frames })) })),
    { parts: movementParts('two') },
  );

  const best = new Map<string, ConfusionPair>();
  for (const c of matrix.cross) {
    const key = `${c.a}\u0000${c.b}`;
    const level: ConfusionLevel = c.distance <= CONFUSION_MAX_DISTANCE ? 'confusable' : 'close';
    const current = best.get(key);
    // `cross` is sorted by the two ids and then the two take ids, so the first of equal distances is the one with the lowest take ids.
    if (c.distance <= CONFUSION_CLOSE_DISTANCE && (current === undefined || c.distance < current.distance)) best.set(key, { a: c.a, b: c.b, takeA: c.takeA, takeB: c.takeB, distance: c.distance, level });
  }
  const pairs = [...best.values()].sort((x, y) => x.distance - y.distance || byId(x.a, y.a) || byId(x.b, y.b));

  const spreads: Record<string, number | null> = {};
  for (const s of [...eligible].sort((x, y) => byId(x.id, y.id))) spreads[s.id] = null;
  for (const w of matrix.within) spreads[w.group] = Math.max(spreads[w.group] ?? Number.NEGATIVE_INFINITY, w.distance);

  return {
    pairs,
    spreads,
    notEnoughTakes: signs.filter((s) => s.takes.length < MIN_TAKES).map((s) => s.id).sort(byId),
    // (n * (n - 1) / 2 is -0 for no signs, which is not the same value as 0 to a strict comparison.)
    compared: eligible.length < 2 ? 0 : (eligible.length * (eligible.length - 1)) / 2,
    skipped: matrix.skipped,
    note: CONFUSION_NOTE,
  };
}

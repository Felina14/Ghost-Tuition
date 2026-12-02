import { HERO_HEIGHT_FRACTION, MAX_POPS, OUCH_TEXT, PLAYER_Y_FRACTION, POP_MS, POP_POINTS_TEXT, POP_RISE_PX, SPARK_COUNT, SPARK_DIST_PX, SPARK_MS, STREAK_SHOW_FROM } from '../draw/constants';
import { laneX } from '../draw/road';
import type { Pop, Spark } from '../draw/types';

/**
 * View-only effects (photo-run-polish Req 7): a grab gives a burst of sparks and a "+10" pop, a hit gives a red "Ouch!" pop. They never enter
 * the game state and nothing in the rules reads them. Everything here is pure: the stage keeps the list and passes the clock in.
 */
export interface FxEntry {
  readonly kind: 'grab' | 'hit';
  readonly text: string;
  readonly at: number;
  /** Where it starts, as a share of the stage width and height. */
  readonly ox: number;
  readonly oy: number;
}

/** The text of a grab pop: "+10", or "+10 x3" (with the real count) on a streak of STREAK_SHOW_FROM or more. */
export function popText(streak: number): string {
  return streak >= STREAK_SHOW_FROM ? `${POP_POINTS_TEXT} x${streak}` : POP_POINTS_TEXT;
}

/** Where the effects of a lane start: above the hero's head in that lane, as shares of the stage. */
const origin = (lane: number): { ox: number; oy: number } => ({ ox: laneX(lane, 0, 1), oy: PLAYER_Y_FRACTION - HERO_HEIGHT_FRACTION });

export function spawnGrab(streak: number, nowMs: number, lane: number): FxEntry {
  return { kind: 'grab', text: popText(streak), at: nowMs, ...origin(lane) };
}

export function spawnHit(nowMs: number, lane: number): FxEntry {
  return { kind: 'hit', text: OUCH_TEXT, at: nowMs, ...origin(lane) };
}

/** Adds an entry and drops the ones that have expired, keeping at most MAX_POPS. */
export function addFx(list: readonly FxEntry[], entry: FxEntry): readonly FxEntry[] {
  return [...pruneFx(list, entry.at), entry].slice(-MAX_POPS);
}

/** The entries still alive at `nowMs` (a pop lives longer than its sparks). */
export function pruneFx(list: readonly FxEntry[], nowMs: number): readonly FxEntry[] {
  return list.filter((e) => nowMs - e.at < POP_MS);
}

/** Directions of the sparks: evenly round the circle, from a fixed table, so the burst is the same every time (no random numbers). */
const SPARK_ANGLES: readonly number[] = Array.from({ length: SPARK_COUNT }, (_, i) => (i / SPARK_COUNT) * Math.PI * 2 + (i % 2 === 0 ? 0 : 0.12));

/**
 * The sparks and pops at `nowMs`, in pixels of a w by h stage. Sparks fly out and fade over SPARK_MS; pops rise POP_RISE_PX and fade over POP_MS.
 * Under reduced motion there are no sparks and pops fade where they appeared, without moving.
 */
export function fxAt(list: readonly FxEntry[], nowMs: number, w: number, h: number, reduced: boolean): { readonly sparks: readonly Spark[]; readonly pops: readonly Pop[] } {
  const sparks: Spark[] = [];
  const pops: Pop[] = [];
  for (const e of list) {
    const age = nowMs - e.at;
    if (age < 0 || age >= POP_MS) continue;
    const x = e.ox * w;
    const y = e.oy * h;
    const t = age / POP_MS;
    pops.push({ text: e.text, kind: e.kind, x, y: y - (reduced ? 0 : POP_RISE_PX * t), alpha: 1 - t });
    if (e.kind === 'grab' && !reduced && age < SPARK_MS) {
      const st = age / SPARK_MS;
      for (const a of SPARK_ANGLES) sparks.push({ x: x + Math.cos(a) * SPARK_DIST_PX * st, y: y + Math.sin(a) * SPARK_DIST_PX * st, alpha: 1 - st });
    }
  }
  return { sparks, pops };
}

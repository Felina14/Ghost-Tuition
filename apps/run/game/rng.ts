/** One draw from the generator: a number in [0, 1) and the next state. */
export interface Draw {
  readonly value: number;
  readonly state: number;
}

/** Turns any number into a 32-bit unsigned seed. A non-finite seed becomes 0. */
export function toSeed(seed: number): number {
  return Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0;
}

/**
 * A 32-bit seeded generator (mulberry32). The whole generator is one integer, so it can live inside the run state.
 * The same state always gives the same draw.
 */
export function nextDraw(state: number): Draw {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

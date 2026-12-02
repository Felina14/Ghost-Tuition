import { HOME_ARRIVAL_STORAGE_KEY } from '../constants';
import { PRODUCT_NAME } from '../ui/components/topbar';

export type ArrivalPart = 'letter' | 'bones' | 'lanterns';

/** One step of the arrival: `at` and `ms` in ms from the start. `index` is the letter (0-based, spaces skipped) or the lantern (0 or 1); 0 for Bones. */
export interface ArrivalStep {
  readonly at: number;
  readonly ms: number;
  readonly what: ArrivalPart;
  readonly index: number;
}

/** Letters drop one by one over the first 900 ms; each takes 300 ms to land. */
const LETTERS_SPAN_MS = 900;
const LETTER_DROP_MS = 300;
/** Bones climbs out of the ground from 300 ms to 1200 ms. */
const BONES_AT_MS = 300;
const BONES_RISE_MS = 900;
/** The two lanterns light at 1200 and 1350 ms, 150 ms each, so the whole arrival ends at 1500 ms (`HOME_ARRIVAL_MS`). */
const LANTERN_AT_MS = [1200, 1350] as const;
const LANTERN_MS = 150;

/** Pure. The arrival steps for a title: one letter step per non-space character, then Bones, then two lanterns. */
export function arrivalSteps(title: string): readonly ArrivalStep[] {
  const letters = [...title].filter((ch) => ch.trim() !== '').length;
  const steps: ArrivalStep[] = [];
  for (let i = 0; i < letters; i += 1) steps.push({ at: Math.round((i * LETTERS_SPAN_MS) / letters), ms: LETTER_DROP_MS, what: 'letter', index: i });
  steps.push({ at: BONES_AT_MS, ms: BONES_RISE_MS, what: 'bones', index: 0 });
  LANTERN_AT_MS.forEach((at, index) => steps.push({ at, ms: LANTERN_MS, what: 'lanterns', index }));
  return steps;
}

/** The steps for "Ghost Tuition". */
export const ARRIVAL_STEPS: readonly ArrivalStep[] = arrivalSteps(PRODUCT_NAME);

/** The time in ms when the last step ends. */
export function arrivalEndMs(steps: readonly ArrivalStep[]): number {
  return steps.reduce((end, s) => Math.max(end, s.at + s.ms), 0);
}

/** The part of `sessionStorage` the arrival uses. */
export interface ArrivalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * True when the arrival should run now: this visit has not had it and motion is allowed. The visit is marked on the
 * first call even when motion is off, so switching motion on later does not play a late arrival. Storage that
 * throws (private mode) counts as "already arrived".
 */
export function shouldArrive(storage: ArrivalStorage, motionAllowed: boolean): boolean {
  try {
    if (storage.getItem(HOME_ARRIVAL_STORAGE_KEY) !== null) return false;
    storage.setItem(HOME_ARRIVAL_STORAGE_KEY, '1');
  } catch {
    return false;
  }
  return motionAllowed;
}

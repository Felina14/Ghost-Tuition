// The checker of rib-xylophone: compares the notes the learner played with the tune, and says which bar to try. Pure: the same input always gives the same
// result, and it reads no clock, no DOM and no random source. The Interpreter below only records keys; it judges nothing.
import type { AppEvent, CheckResult, Interpreter, Item, JsonObject, JsonValue } from '../../skeleton/index';
import { BAR_COUNT, BAR_PART_PREFIX, FIRST_LEVEL_SUPPORT, LONGER_HINT_LEVEL, MAX_TUNE_NOTES, MIN_CHECKED_NOTES, NOTE_EVENT, UNKNOWN_SUPPORT_HINT_LEVEL, WRONG_NOTE_CODE } from './constants';

/** A bar number from 1 to `BAR_COUNT`. */
export type Bar = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** The result of comparing the played notes with a tune. */
export type Verdict =
  | { readonly kind: 'correct' }
  /** The notes so far match. `next` is the position of the next note. */
  | { readonly kind: 'incomplete'; readonly next: number }
  /** `position` is the first wrong note. `tryBar` is the bar the tune has there, or null for an extra note after the end. */
  | { readonly kind: 'wrong'; readonly position: number; readonly tryBar: Bar | null }
  | { readonly kind: 'uncertain' };

/** True for an integer from 1 to `BAR_COUNT`. */
export function isBar(value: unknown): value is Bar {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= BAR_COUNT;
}

function isBarList(value: unknown, min: number, max: number): value is readonly Bar[] {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every(isBar);
}

/** The tune of an item (`target.notes`), or null when the item has none or it is not 1 to `MAX_TUNE_NOTES` bars. */
export function tuneOf(item: Item | null): readonly Bar[] | null {
  const notes = item?.target?.['notes'];
  return isBarList(notes, MIN_CHECKED_NOTES, MAX_TUNE_NOTES) ? notes : null;
}

/**
 * Compares the played notes with the tune. The first note that differs gives `wrong` at once, even if the tune is not finished. An unreadable tune, or a played
 * value that is not a bar, gives `uncertain`: the code cannot tell, so it never says `wrong`.
 */
export function compareTunes(played: readonly number[], tune: readonly number[]): Verdict {
  if (!isBarList(tune, MIN_CHECKED_NOTES, MAX_TUNE_NOTES)) return { kind: 'uncertain' };
  if (!Array.isArray(played) || !played.every(isBar)) return { kind: 'uncertain' };
  const shared = Math.min(played.length, tune.length);
  for (let i = 0; i < shared; i++) {
    if (played[i] !== tune[i]) return { kind: 'wrong', position: i, tryBar: tune[i] as Bar };
  }
  if (played.length === tune.length) return { kind: 'correct' };
  if (played.length < tune.length) return { kind: 'incomplete', next: played.length };
  return { kind: 'wrong', position: tune.length, tryBar: null };
}

/** The help level, 1 to 4: 4 for a longer tune, 1 to 3 for the support levels `all-lit`, `first-lit` and `none`, and 3 for any other name. */
export function hintLevel(supportLevel: string, item: Item | null): 1 | 2 | 3 | 4 {
  if (item?.target?.['longer'] === true) return LONGER_HINT_LEVEL;
  const index = FIRST_LEVEL_SUPPORT.indexOf(supportLevel);
  return index < 0 ? UNKNOWN_SUPPORT_HINT_LEVEL : ((index + 1) as 1 | 2 | 3);
}

/** The positions of a tune of `length` notes that have a light on the bar to play: every position at level 1, the first at level 2, none at levels 3 and 4. */
export function guidedPositions(level: 1 | 2 | 3 | 4, length: number): readonly number[] {
  if (!Number.isInteger(length) || length < 1) return [];
  if (level === 1) return Array.from({ length }, (_, i) => i);
  if (level === 2) return [0];
  return [];
}

/**
 * Turns a `note` event into a result. The notes so far matching gives no result yet (null); a wrong note is a mistake that names the bar to try
 * (`bodyPart` `bar-<n>`); an unreadable event, tune, or an extra note with no bar to name is `uncertain`. Other events give no result.
 */
export function onAppEvent(event: AppEvent, item: Item | null): CheckResult | null {
  if (event.type !== NOTE_EVENT) return null;
  const played = event.payload['played'];
  const tune = tuneOf(item);
  if (tune === null || !Array.isArray(played)) return { status: 'uncertain' };
  const verdict = compareTunes(played as readonly number[], tune);
  switch (verdict.kind) {
    case 'correct':
      return { status: 'correct' };
    case 'incomplete':
      return null;
    case 'uncertain':
      return { status: 'uncertain' };
    case 'wrong':
      if (verdict.tryBar === null) return { status: 'uncertain' };
      return {
        status: 'mistake',
        mistake: {
          code: WRONG_NOTE_CODE,
          bodyPart: `${BAR_PART_PREFIX}${verdict.tryBar}`,
          expected: String(verdict.tryBar),
          actual: String(played[verdict.position]),
          hint: `Try bar ${verdict.tryBar}.`,
        },
      };
  }
}

/** What the Interpreter remembers: the bars played so far in this attempt. */
export interface State {
  readonly played: readonly Bar[];
}

const KEY_TO_BAR: Readonly<Record<string, Bar>> = { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8 };

/** Keys 1 to 8 play a bar. Every other key and input is ignored, and `context` starts a fresh attempt. It judges nothing. */
export const interpreter: Interpreter<State> = {
  eventTypes: [NOTE_EVENT],
  initial: () => ({ played: [] }),
  step(state, input) {
    if (input.kind === 'context') return { state: { played: [] }, events: [] };
    if (input.kind !== 'key' || input.repeat === true) return { state, events: [] };
    const bar = Object.hasOwn(KEY_TO_BAR, input.key) ? KEY_TO_BAR[input.key] : undefined;
    if (bar === undefined || state.played.length >= MAX_TUNE_NOTES) return { state, events: [] };
    const played = [...state.played, bar];
    const payload: JsonObject = { bar, played };
    return { state: { played }, events: [{ type: NOTE_EVENT, payload }] };
  },
  inProgress: (state) => state.played.length > 0,
  resetGesture: () => ({ played: [] }),
  committed: (state): JsonValue => ({ played: [...state.played] }),
};

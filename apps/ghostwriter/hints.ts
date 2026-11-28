// The one table of hint lines (design.md "Hints", Req 9). Fixed, short, playful and child-safe. The Ghost phrases feedback from the
// Mistake_Event only; these lines are the `hint` field of that event. `{glyph}` is the Glyph label, `{says}` the stroke's own caption.
import type { MistakeCode, MistakeDetail } from './types';

/** The friendly opener used for the first mistake of a session, so a sensitive child never meets "Boo!" first (Req 9.5). */
export const GREETING = "Hello, it's me, your friendly ghost!";

/** Words no line may contain, matched as whole words (Req 9.3). */
export const BANNED_WORDS: readonly string[] = ['wrong', 'bad', 'stupid', 'slow', 'fail', 'dumb', 'ugly'];

export type HintKey = 'stroke-order' | 'stroke-count-extra' | 'stroke-count-missing' | 'shape';

export interface HintLines {
  /** Used after the first mistake of the session. */
  readonly normal: string;
  /** Used for the first mistake of the session. Starts with GREETING. */
  readonly first: string;
}

export const HINT_LINES: Readonly<Record<HintKey, HintLines>> = {
  'stroke-order': {
    normal: "Boo! Your {glyph} looks sleepy. Let's wake it up: {says}.",
    first: `${GREETING} Let's look at {glyph} together: {says}.`,
  },
  'stroke-count-extra': {
    normal: 'Boo! Your {glyph} has a spare stroke. Try it with one stroke fewer!',
    first: `${GREETING} Let's try {glyph} again with one stroke fewer.`,
  },
  'stroke-count-missing': {
    normal: "Boo! Your {glyph} needs one more stroke. Let's add it!",
    first: `${GREETING} Let's add one more stroke to {glyph}.`,
  },
  shape: {
    normal: "Boo! Your {glyph} is playing hide and seek. Follow the dots and let's find it!",
    first: `${GREETING} Let's trace {glyph} slowly together.`,
  },
};

/** Said when a stroke has no caption of its own. */
export const DEFAULT_SAYS = 'start at the dot and follow the arrow';

/** The table key for a mistake. */
export function hintKey(code: MistakeCode, detail: MistakeDetail): HintKey {
  if (code === 'stroke-order') return 'stroke-order';
  if (code === 'stroke-count') return detail === 'missing' ? 'stroke-count-missing' : 'stroke-count-extra';
  return 'shape';
}

/** A stroke caption as it reads inside a sentence: trimmed and without final punctuation. An empty caption becomes DEFAULT_SAYS. */
function sentence(says: string): string {
  const t = says.trim().replace(/[.!?\s]+$/u, '');
  return t.length === 0 ? DEFAULT_SAYS : t;
}

/**
 * The hint line for a mistake. Slots are filled in one pass, so text inside `glyph` or `says` is never read as a slot.
 * `firstMistake` is true when the Lesson_State has no mistake yet in this session.
 */
export function hintFor(code: MistakeCode, detail: MistakeDetail, glyph: string, says: string, firstMistake: boolean): string {
  const lines = HINT_LINES[hintKey(code, detail)];
  const template = firstMistake ? lines.first : lines.normal;
  const cleaned = sentence(says);
  return template.replace(/\{(glyph|says)\}/gu, (_m, slot: string) => (slot === 'glyph' ? glyph : cleaned));
}

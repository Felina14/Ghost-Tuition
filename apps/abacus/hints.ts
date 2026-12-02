// The one table of hint texts (design.md "Technique and rules", Req 8.9). Static: the same input always gives the same text.
// Texts are kind and short, and name the finger and the correct finger.
import type { Finger, RodIndex } from './types';

/** The closed set of mistake codes (Req 9.2). */
export type MistakeCode = 'wrong-finger-remove' | 'wrong-finger-set' | 'wrong-finger-upper' | 'wrong-rod' | 'wrong-value' | 'wrong-answer';

/** Every mistake code, in one list: the closed set of requirement 9.2. */
export const MISTAKE_CODES: readonly MistakeCode[] = ['wrong-finger-remove', 'wrong-finger-set', 'wrong-finger-upper', 'wrong-rod', 'wrong-value', 'wrong-answer'];

/** Captions for results that are uncertain, never a mistake (Req 8.6, 8.7). The Skeleton shows them with the result. */
export const UNCERTAIN_CAPTIONS = {
  'out-of-range': 'That bead is already there',
  ambiguous: 'I could not tell which finger moved',
  /** A spoken or typed answer that is not a whole number from 0 to 999 (Req 14.4). */
  'no-number': 'I did not catch a number. Try again',
} as const;

export const HINTS = {
  /** Removing lower beads with a finger other than the index. Requirement 8.2 gives the thumb text. */
  'wrong-finger-remove': {
    thumb: 'You used your thumb to remove. Use your index finger.',
    other: 'You used a different finger to remove. Use your index finger.',
  },
  /** Setting lower beads with a finger other than the thumb. Requirement 8.3. */
  'wrong-finger-set': {
    index: 'Use your thumb to push the beads up.',
    other: 'Use your thumb to push the beads up.',
  },
  /** Moving the upper bead with a finger other than the index. Requirement 8.4. */
  'wrong-finger-upper': {
    thumb: 'Move the top bead with your index finger.',
    other: 'Move the top bead with your index finger.',
  },
  'wrong-value': 'Not quite. Look at the rods and try again.',
  'wrong-answer': 'Not quite. Try the sum again in your head.',
} as const;

/** Rod names by index: the ones rod is the learner's right. */
export const ROD_NAMES: readonly [string, string, string] = ['ones', 'tens', 'hundreds'];

/** The short name under each rod on the board: its place value (screens-look brief: 100s, 10s, 1s). */
export const ROD_SHORT: readonly [string, string, string] = ['1s', '10s', '100s'];

/** "Rod 0: ones". */
export function rodLabel(rod: RodIndex): string {
  return `Rod ${rod}: ${ROD_NAMES[rod]}`;
}

/**
 * Hint for a move on a Rod the Item does not use (Req 8.5). Built from the structured event (the expected and the actual rod) and never shown when the hand is
 * already over the expected rod: then it returns `null`. With the mirrored preview it names the side the learner sees, using the one convention (rod 0 is the
 * learner's right, the last rod the learner's left): "Move your hand over the Ones column, on your right." Unmirrored it names only the column.
 */
export function wrongRodHint(expectedRod: RodIndex, actualRod: RodIndex | null, mirrored: boolean): string | null {
  if (actualRod === expectedRod) return null;
  const name = ROD_NAMES[expectedRod];
  const column = `${name.charAt(0).toUpperCase()}${name.slice(1)} column`;
  const where = !mirrored ? '' : expectedRod === 0 ? ', on your right' : expectedRod === ROD_NAMES.length - 1 ? ', on your left' : ', in the middle';
  return `Move your hand over the ${column}${where}.`;
}

/** What the learner would call each finger, in sentences. */
export const FINGER_NAME: Readonly<Record<Finger, string>> = { thumb: 'thumb', index: 'index finger', other: 'other finger' };

/** The body part to outline and label on the learner's skeleton for each finger (Req 8.8). */
export const FINGER_BODY_PART: Readonly<Record<Finger, string>> = { thumb: 'right thumb', index: 'right index finger', other: 'right hand finger' };

// The authentic soroban technique (design.md "Technique and rules", Req 8). Pure.
// Thumb sets lower beads, index removes lower beads, index moves the upper bead in both directions.
import { FINGER_BODY_PART, FINGER_NAME, HINTS } from './hints';
import type { MistakeCode } from './hints';
import type { BeadMove, Finger } from './types';

export type TechniqueResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: Extract<MistakeCode, 'wrong-finger-remove' | 'wrong-finger-set' | 'wrong-finger-upper'>;
      /** The moving finger's body part, for the outline and label on the learner's skeleton. */
      readonly bodyPart: string;
      readonly expected: string;
      readonly actual: string;
      readonly hint: string;
    };

/** The finger the technique asks for, by bead and direction. */
export function authenticFinger(bead: BeadMove['bead'], direction: BeadMove['direction']): Finger {
  if (bead === 'upper') return 'index';
  return direction === 'set' ? 'thumb' : 'index';
}

/**
 * Judges the finger of a mid-air move. A move with no `finger` (touch or keys) is never judged: `{ok: true}` (Req 8.10).
 * A wrong finger gives the code, body part, expected and actual finger and hint text of requirement 8.
 */
export function techniqueOf(move: BeadMove): TechniqueResult {
  const finger = move.finger;
  if (finger === undefined) return { ok: true };
  const expected = authenticFinger(move.bead, move.direction);
  if (finger === expected) return { ok: true };
  const base = { bodyPart: FINGER_BODY_PART[finger], expected: FINGER_NAME[expected], actual: FINGER_NAME[finger] };
  if (move.bead === 'upper') return { ok: false, code: 'wrong-finger-upper', ...base, hint: HINTS['wrong-finger-upper'][finger === 'thumb' ? 'thumb' : 'other'] };
  if (move.direction === 'set') return { ok: false, code: 'wrong-finger-set', ...base, hint: HINTS['wrong-finger-set'][finger === 'index' ? 'index' : 'other'] };
  return { ok: false, code: 'wrong-finger-remove', ...base, hint: HINTS['wrong-finger-remove'][finger === 'thumb' ? 'thumb' : 'other'] };
}

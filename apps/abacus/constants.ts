// Phantom Abacus constants (design.md "Named constants"). The board geometry (the beam height and the counter height) is the Skeleton's:
// BOARD_BEAM_Y and BOARD_COUNTER_H, so the drawing and the touch hit test have one source. Every value is a starting value and a tuning point.
// Each has a rationale comment directly above it.
import { MIN_STROKE_EXTENT } from '../../skeleton/index';

/** Fingertip travel below which no direction is claimed (board-width units for touch). About 4% of the board: above hand tremor (0.005 to 0.01) and about half a bead pitch. */
export const DIRECTION_MIN_TRAVEL = 0.04;
/** A stroke shorter than the Skeleton's "not a shape" extent is a tap. Reusing the Skeleton constant keeps tap and stroke consistent. */
export const TAP_MAX_EXTENT = MIN_STROKE_EXTENT;
/** Largest number the soroban can show: three rods, 999. */
export const MAX_ANSWER = 999;
/** "nine hundred and ninety nine" is 5 to 6 tokens. The cap stops a long phrase from being parsed as an answer. */
export const MAX_ANSWER_WORDS = 6;
/** Most labels the recap names in each list before it says "and more". Six short Problems read well in one sentence and keep the text far below MAX_RECAP_CHARS for ordinary labels. */
export const RECAP_LISTED_LABELS = 6;
/** Longest label, in characters, the recap prints before cutting it with an ellipsis. Item labels here are short ("12 + 13"); the cut only guards the length limit against a strange manifest. */
export const RECAP_LABEL_CHARS = 40;
/** Rods the solver works on. Fixed by the board (ones, tens, hundreds) and by the scope 0 to 999. */
export const SOLVER_RODS = 3;
/** Longest Sum_Text, in code units, that the parser reads. The longest valid text, "999 minus 999 = ?", is 17 characters. 40 allows generous white space and a trailing "?" or ".", and cuts off pasted paragraphs before any pattern runs. */
export const MAX_SUM_TEXT_CHARS = 40;
/** Upper bound on the Moves of one sum: at most 3 Digit_Steps, each touching at most 3 rods (itself plus a cascade of carries), each rod needing at most 2 Moves (upper and lower). 3 x 3 x 2 = 18. The exhaustive test asserts it and records the real maximum. */
export const MAX_SOLVER_MOVES = 18;
/** Most board states kept in the Attempt_Trail. Repeating a three-digit sum commits about 10 to 30 states; 200 leaves room for fumbling and retries and bounds memory. The oldest are dropped, which only affects the choice between the two correct notes. */
export const MAX_TRAIL_LENGTH = 200;
/** Prefix of the id of a free-practice item, so it can never be mistaken for a lesson item id. */
export const ASK_ITEM_ID_PREFIX = 'ask-';
/** The `target.tags` value that tells the demonstration and the rules that an item is an asked sum. */
export const ASK_TAG = 'ask';
/** The four method labels of the brief, as the exact strings used in captions and in the method note. */
export const METHOD_NAMES: readonly ['direct', 'five-complement', 'ten-complement', 'combined'] = ['direct', 'five-complement', 'ten-complement', 'combined'];

// Practice-test mode (the practice-test spec, design.md, "Practice-test mode").

/** Most Attempt_Records the practice log keeps. A long test session at about 10 attempts a minute for 1.5 hours is about 900 rows, and 1000 rows is under 100 KB as CSV, so memory and download size stay small. When the log is full it stops adding and says so; it never drops an earlier row. */
export const MAX_PRACTICE_RECORDS = 1000;
/** The hidden toggle that turns practice-test mode on (the page address has this query). A fixed, unlisted value, so a visitor never meets it by accident. It is not a secret and not security: it only hides a testing aid. */
export const PRACTICE_QUERY = 'test=1';
/** The six columns of a practice record and of its CSV header, in one place so the writer, the parser and the tests agree. */
export const PRACTICE_CSV_COLUMNS = ['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp'] as const;

/** A typed answer here is a word or a short phrase. 200 code points covers a phrase in Tamil or Hindi (multi-code-point graphemes). */
export const MAX_TRANSCRIPT_CHARS = 200;
/** The plain line shown when an App's free-input `resolve` or its demonstration fails. Friendly and blame-free; the details go to a diagnostic. */
export const FREE_INPUT_FAILED_TEXT = 'Bones could not read that. Please try again.';

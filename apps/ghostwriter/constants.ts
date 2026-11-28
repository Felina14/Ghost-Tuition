// Ghost Writer constants (design.md "Named constants"). Every value is a starting value and a tuning point: the two match distances
// must be tuned on real writing by children aged 4 to 8 (needs human). Distances are in the normalised space of `normaliseStrokes`
// (the whole attempt's longer bounding-box side is 1). Each constant has a rationale comment directly above it.
import { MIN_STROKE_EXTENT } from '../../skeleton/index';

/** Enough points to follow a letter's curves (a loop or a bump needs 6 to 10), few enough to be cheap and to smooth finger jitter. A common choice for template matching. */
export const RESAMPLE_POINTS = 32;
/** Mean point distance up to which a stroke counts as the Template stroke. A finger line is about 10 mm wide on a letter about 100 mm tall, so 0.10 is one line width: a child who follows the guide stays inside it, and a shaky 5-year-old mostly does. First guess, to be tuned on real data. */
export const MATCH_MAX_DISTANCE = 0.1;
/** Mean distance from which a stroke is clearly a different shape. About twice MATCH_MAX_DISTANCE, so the `uncertain` band (0.10 to 0.22) is wide, as correctness.md asks. Different letters such as A and C differ by 0.25 or more on the authored Templates. First guess, to be tuned on real data. */
export const MISMATCH_MIN_DISTANCE = 0.22;
/** A straight stroke needs two points. A manifest test rejects a Template stroke with fewer. */
export const TEMPLATE_MIN_POINTS = 2;
/** The most strokes an authored Glyph has (the Tamil letters need 3 to 4). Order matching tries every permutation, so 4 (24 cases) bounds the work. A manifest test rejects more. */
export const MAX_TEMPLATE_STROKES = 4;
/** A normalised stroke whose path is shorter than this is a tap, not a shape. Reuses the Skeleton's "not a shape" extent so that a tap and a stroke agree. */
export const STROKE_MIN_LENGTH = MIN_STROKE_EXTENT;
/** More strokes than this in one Glyph is scribbling, so the attempt is `uncertain` without matching. Twice the largest Template (4), which covers every honest retry inside one Cell. */
export const ATTEMPT_MAX_STROKES = 8;
/** Tempo of the Chant beat in beats per minute: a relaxed, steady count for a nursery-rhyme chant a child can follow, about a walking pace. Passed to the Skeleton as `beatBpm`. First guess (needs human). */
export const BEAT_BPM = 90;
/** Most words the Chant names. Six words keep the Chant under MAX_RECAP_CHARS (400) with the fixed lines, and keep it short enough for a 4 to 8 year old to follow. */
export const MAX_CHANT_LABELS = 6;
/** Longest label the Chant names, in code points. The same size as the Skeleton's own recap label cut (40), which Apps cannot read. A longer label is left out whole, never cut in the middle of a word, so the Chant only holds words that were passed. */
export const CHANT_LABEL_MAX_CHARS = 40;
/** The only words the Chant may contain besides the session's labels: the words of its fixed lines, lower case, as the Chant tokenizer (letters, marks and numbers) splits them. Equal to the words of the fixed lines in recap.ts, which a test checks. */
export const CHANT_VOCABULARY: readonly string[] = [
  'again', 'and', 'are', 'at', 'back', 'boo', 'come', 'for', 'friendly', 'from', 'ghost', 'hello', 'hip', 'hooray', 'i', 'it', 'just',
  'let', 'look', 'me', 'some', 'soon', 'through', 'too', 'tried', 'true', 'try', 'us', 'was', 'we', 'with', 'words', 'write', 'wrote', 'you', 'your',
];

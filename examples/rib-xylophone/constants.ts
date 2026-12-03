// Named constants of the rib xylophone example. Each has a comment on how it was chosen (correctness.md). Values are starting values.

/** The number of bars on Bones's chest. The brief: eight ribs. */
export const BAR_COUNT = 8;

/** The fewest notes in a tune of the lesson file. The brief: tunes of 4 to 8 notes. The checker itself accepts any tune from 1 note. */
export const MIN_TUNE_NOTES = 4;

/** The most notes in a tune. The brief says 8, and 8 steps fit the Skeleton's demonstration limit of 12 steps (one step per note). */
export const MAX_TUNE_NOTES = 8;

/** The fewest notes the checker can judge: a tune with no notes has nothing to compare, so it is `uncertain`. */
export const MIN_CHECKED_NOTES = 1;

/** The number of tunes in the lesson file. The brief: five. */
export const TUNE_COUNT = 5;

/** The number of help levels. The brief: four (every note lit, first note lit, nothing lit, longer tunes). */
export const HINT_LEVEL_COUNT = 4;

/** The support level names in `lesson.json`, most help first. Index 0 is help level 1, index 2 is help level 3. */
export const FIRST_LEVEL_SUPPORT: readonly string[] = ['all-lit', 'first-lit', 'none'];

/** The help level of a support name the app does not know: 3, which lights nothing, so an unknown name never gives more help than the lesson intended. */
export const UNKNOWN_SUPPORT_HINT_LEVEL = 3;

/** The help level of an item marked `"longer": true`: the longer tunes are always played with no light. */
export const LONGER_HINT_LEVEL = 4;

/** The event type the Interpreter reports for each note the learner plays. */
export const NOTE_EVENT = 'note';

/** The mistake code of a wrong note. */
export const WRONG_NOTE_CODE = 'wrong-note';

/** The prefix of the `bodyPart` of a mistake: `bar-3` names bar 3, which the work view outlines and labels. */
export const BAR_PART_PREFIX = 'bar-';

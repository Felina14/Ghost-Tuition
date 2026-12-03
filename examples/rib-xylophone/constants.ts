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

// ---- Sound ----

/**
 * The pitch of each bar in Hz, bar 1 first: a major pentatonic scale over two octaves (C D E G A C D E). Any order of these notes sounds pleasant, which suits a
 * child pressing bars to find the tune. Strictly rising, and inside the Skeleton's tone range.
 */
export const BAR_FREQS_HZ: readonly number[] = [262, 294, 330, 392, 440, 523, 587, 659];

/** How long a bar rings, in ms. Long enough to hear the pitch, short enough that a quick tune does not smear. */
export const TONE_MS = 450;

/** How long a bar the learner played stays lit, in ms: as long as its tone. With motion off the light is steady for this time too (no pulse). */
export const BAR_LIT_MS = 450;

/** How long a bar shakes when a mistake names it, in ms. One left-right-left shake in this time is under 3 a second (theme.md). */
export const BAR_SHAKE_MS = 450;

/**
 * When the work view starts the next attempt after a mistake: the next turn of the event loop. The Interpreter keeps the wrong note until it gets a `context`
 * input, so a note played before the restart would be judged against it and counted as a second mistake. Zero keeps that window to one tick.
 */
export const RESTART_DELAY_MS = 0;

// ---- Drawing ----

/**
 * The colour of each bar, bar 1 first: eight different warm hues from coral through amber to rose. Decoration, so they are defined in `theme.css` as `--rib-1`
 * to `--rib-8` (a test checks the two agree). Starting values, tuned by the contrast test and on a screen.
 */
export const BAR_COLOURS: readonly string[] = ['#ff6b6b', '#ff8e53', '#ffa94d', '#ffc145', '#ffd166', '#f4a261', '#e76f51', '#ff9aa2'];

/** The colour of the number on a lit bar: the Skeleton's `--bones-on-warm`, dark text on a bright fill. Read by the contrast test. */
export const LIT_LABEL_COLOUR = '#1a1033';
/** The colour of the number on a bar that is not lit: the Skeleton's `--bones-bone`. */
export const UNLIT_LABEL_COLOUR = '#f4efe4';
/** The page background the bars sit on: the Skeleton's `--bones-bg`. Read by the contrast test. */
export const NIGHT_COLOUR = '#0d0b1e';

/**
 * The share of a bar's own colour in its dim shade (the rest is `--bones-bg`). A bar that is not lit is a dimmer shade of its own colour and never grey.
 * 0.45 keeps the bone-white number on every dim bar at 4.5:1 or more (the brightest hue, amber, needs it: 0.55 gave 3.7:1 and 0.65 gave 2.8:1). A dim bar that dark is
 * under 3:1 against the night background, so every bar also has a 2 px edge in its full colour (6:1 or more), which carries the 3:1 for the shape.
 */
export const BAR_UNLIT_MIX = 0.45;

/** The height of each bar as a share of the tallest, bar 1 longest and bar 8 shortest, like a xylophone. */
export const BAR_HEIGHT_FRACTIONS: readonly number[] = [1, 0.93, 0.86, 0.79, 0.72, 0.65, 0.58, 0.5];

/** The smallest side of a bar in px. 44 px is the touch-target minimum (accessibility.md, theme.md). */
export const MIN_HIT_PX = 44;

/** Below this width of the work area the bars go into two rows of four, so each stays at least `MIN_HIT_PX` wide. Eight bars of 44 px and seven gaps need about 410 px. */
export const RIB_NARROW_PX = 600;

/** The width of the ring around a bar the Guide lights, in px. The ring and a dot mark the Guide, so it is never colour alone. */
export const GUIDE_RING_PX = 3;

/** The label of a bar a mistake names. Three words. `{n}` is the bar number. */
export const MARK_LABEL = 'Try bar {n}';

/** The most words the screen may show outside Bones's speech bubble at rest (theme.md, Look bar). A bar number counts as a word. */
export const MAX_WORDS_OUTSIDE_BUBBLE = 25;

// ---- The screen at 1280x720 (design.md "Named constants") ----

/** The side of Bones's head in the teacher slot, in px, at the wide layout. */
export const RIB_TEACHER_PX = 224;
/** How far the ribcage reaches up under Bones's head, in px, so the head sits on the chest. */
export const RIB_HEAD_OVERLAP_PX = 40;
/**
 * The most the head may reach down into the board, as a share of the board's height. The two middle bars (4 and 5, which sit under the head) start about 18% of the
 * board's height below its top, so the head stays above them when it reaches down no more than 15%. A short screen therefore gets a smaller overlap than 40 px.
 */
export const RIB_HEAD_OVERLAP_MAX_SHARE = 0.15;
/** The widest the rib board gets, in px. Together with Bones's head it covers more than 55% of a 1280 by 720 screen. */
export const RIB_WORK_MAX_W_PX = 920;
/** The height of the bottom row that holds "Listen again" and the Tools button, in px (the primary button is 56 px tall inside it). */
export const RIB_ACTION_ROW_PX = 80;
/** The height of the speech bubble beside Bones at the wide layout, in px. */
export const RIB_BUBBLE_H_PX = 160;
/** The width of the open Tools tray, in px. */
export const RIB_TRAY_W_PX = 368;
/** Height in px of the row of Bones's head and his bubble on a phone. */
export const RIB_PHONE_ROW_PX = 88;
/** The room a bubble's text leaves around it, in px: its side padding and its own chrome (the same numbers the other Look bar screens use). */
export const RIB_BUBBLE_SIDE_PX = 80;
export const RIB_BUBBLE_CHROME_PX = 36;

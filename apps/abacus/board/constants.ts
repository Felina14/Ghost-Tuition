// The board's own constants: the counter board, its Look bar drawing and layout, the bone hand, the result banner, the prompt token and the touch
// surface. They moved here from the Skeleton with their code (true-skeleton task 4), each with the comment that says how its value was chosen.
import { LEAN_BUBBLE_MIN_PX } from '../../../skeleton/index';

/** Height of the beam, as a fraction of the board height. The upper deck gets 0.3 of the height and the four lower counters get 0.4 plus slack, so the top deck is smaller than the bottom one, as on a counting frame. */
export const BOARD_BEAM_Y = 0.3;
/** Height of one counter, as a fraction of the board height: one tenth, so four counters plus gaps fill the lower deck and a finger-sized touch target remains (about 36 px on a 360 px board, over the 24 px minimum). */
export const BOARD_COUNTER_H = 0.1;
/** How long the ghost takes to fade up and away when its Problem is solved, in milliseconds. A single fade, not a flash: long enough for a child to see it go (nearly a second), short enough not to hold up the next Problem, and far slower than the 3 changes a second the steering allows. */
export const BANISH_MS = 900;
/** Clear space, as a fraction of the board height, between the beam and the nearest drawn counter above it and below it. One third of a counter slot (0.033, about 12 px on a 360 px board): enough that the beam reads as a line between two sections at the smallest board size, small enough that the lower deck still holds four counters. A test checks it in all 1000 states of a three-column board. */
export const BOARD_BEAM_GAP = BOARD_COUNTER_H / 3;
/** Share of a counter slot's height that the drawn counter fills. 90% leaves a small gap between counters in one column. */
export const BOARD_COUNTER_HEIGHT_SHARE = 0.9;
/** Share of a counter slot's width that the drawn counter fills. 70% leaves a visible gap between neighbouring columns. */
export const BOARD_COUNTER_WIDTH_SHARE = 0.7;
/** Longest column label, in characters. A label such as "Column 2, hundreds" is 19; 40 leaves room for another language and still fits under a column on a phone when it wraps. */
export const BOARD_LABEL_MAX_CHARS = 40;
/** Most columns a board draws. Eight columns of at least 36 px fit a 320 px wide screen; a manifest needs at most a few, so the cap only stops a bad shape from drawing hundreds of elements. */
export const BOARD_MAX_COLUMNS = 8;
/** Longest short column name (`short`) on the Look bar board, in characters. Six fits under a 64 px counter at 16 px (for example a place value such as `1000s`). */
export const BOARD_SHORT_MAX_CHARS = 6;
/** Height in px of the bottom row: the Check button plus 12 px above and below. */
export const LOOK_ACTION_ROW_PX = 88;
/** Clear gap in px between a counter and the beam (and between a resting counter and the frame edge), at the reference size. The brief: always a clear 6 px. */
export const LOOK_BEAD_BEAM_GAP_PX = 6;
/** Counter height in px at the reference size. The brief: about 64 by 40. */
export const LOOK_BEAD_H_PX = 40;
/** Gap in px between two counters on one column that rest against each other, at the reference size. Felina's review: counters touch or leave 2 px, never overlap; 2 px keeps each lozenge readable. */
export const LOOK_BEAD_STACK_GAP_PX = 2;
/** Counter width in px at the reference size. The brief: about 64 by 40. */
export const LOOK_BEAD_W_PX = 64;
/** Diameter in px of the dark dot on the beam at the ones column, at the reference size. The review asked for about 6 px, but 6 px was hard to see in the first look at the screen, so 8 px; a dark dot on the light beam is then easy to see. */
export const LOOK_BEAM_DOT_PX = 8;
/** Thickness in px of the beam at the reference size. The brief asks for a thick bone-white bar; 16 px (a little thicker than the 14 px frame) reads clearly as a solid bar, and review of the first drawing found 14 px too thin on screen. */
export const LOOK_BEAM_THICK_PX = 16;
/** Share of the viewport height the counter board frame takes on a wide screen. The brief: about 70% of the height (504 px at 720). */
export const LOOK_BOARD_HEIGHT_FRACTION = 0.7;
/** Share of the viewport width the counter board frame takes on a wide screen. The brief: about 60% of the width. */
export const LOOK_BOARD_WIDTH_FRACTION = 0.6;
/** What the bubble adds round its text, in px: 16 px padding above and below and a 2 px border. */
export const LOOK_BUBBLE_CHROME_PX = 36;
/** Height in px of the bubble on a wide screen: two lines of 22 px at line-height 1.4 (about 62 px) plus 16 px padding above and below, rounded up to the lean minimum. */
export const LOOK_BUBBLE_H_PX = LEAN_BUBBLE_MIN_PX;
/** What the bubble takes off the width for its text, in px: padding (16 left, 60 right for the replay button) and the border. */
export const LOOK_BUBBLE_SIDE_PX = 80;
/** Smallest height in px of the corner camera on a wide Look bar screen. Under this the window is too small to show a hand, so there is no camera (Air mode is then not offered). */
export const LOOK_CAMERA_MIN_PX = 96;
/** Clear gap in px between the counters of neighbouring columns, at the reference size. Review asked for 8 to 12 px so the counters nearly fill the space like a real counter board; 10 is the middle. Column spacing is the counter width plus this. */
export const LOOK_COLUMN_GAP_PX = 10;
/** Smallest height in px kept for the status dock under the corner camera on a wide Look bar screen: one line of the tracking banner with its ghost. */
export const LOOK_DOCK_MIN_PX = 64;
/** Most device pixels per CSS pixel the board canvas uses. Two is sharp on a phone and keeps a 768 by 504 board cheap enough for 20 fps. */
export const LOOK_DPR_MAX = 2;
/** Corner radius in px of the wooden frame at the reference size. The brief: 18 px. */
export const LOOK_FRAME_RADIUS_PX = 18;
/** Thickness in px of the wooden frame at the reference size. The brief: 14 px. */
export const LOOK_FRAME_THICK_PX = 14;
/** Blur in px of the glow round a counter at the beam on the Look bar board, at the reference size. Below the 6 px beam gap, so the glow never reaches the beam and a counter never looks as if it touched it (Felina's review). */
export const LOOK_GLOW_BLUR_PX = 4;
/** Line width in px of the one outline around the board's own columns on the Look bar board, at the reference size. It marks the live columns among the spare ones (screens-look review, option a). */
export const LOOK_GROUP_OUTLINE_PX = 2;
/** How opaque the bone hand of the demonstration is (0 to 1). The brief: a translucent bone hand, so the counter under it stays visible. */
export const LOOK_HAND_ALPHA = 0.45;
/** How far in from the left and right, as a share of the counter width, the top and bottom edges of the lozenge start. A quarter makes a flattened hexagon with a clear flat top and bottom. */
export const LOOK_LOZENGE_INSET = 0.25;
/** How strongly a spare column (one that only fills the frame, not part of the board) is drawn on the Look bar board (0 to 1). Clearly dimmer than the board's own columns, but still seen as part of the wooden board. */
export const LOOK_OFF_ALPHA = 0.3;
/** Width in px of the value readout box, right-aligned above the frame. Room for a five-digit number at 56 px. */
export const LOOK_READOUT_W_PX = 240;
/** Brightness of a resting counter compared with an active one. The brief: about 55%. Applied to each colour channel, so the hue stays and the counter is never grey. */
export const LOOK_REST_BRIGHTNESS = 0.55;
/** Width in px of a column line (a thin brass line) at the reference size. */
export const LOOK_ROD_PX = 3;
/** Length in ms of the one shake of a wrong column line. Long enough to read, short enough to be one beat, and well under three flashes a second (theme.md). */
export const LOOK_SHAKE_MS = 400;
/** Largest sideways swing in px of a wrong column's one shake, at the reference size. Big enough to see, small enough to stay on its own column. */
export const LOOK_SHAKE_PX = 8;
/** Sparks around a correct answer. The brief says "a few"; six is visible and cheap. */
export const LOOK_SPARK_COUNT = 6;
/** Smallest Bones in px when a long caption makes the bubble tall. Bones gives way to the words, never the other way round. */
export const LOOK_TEACHER_MIN_PX = 96;
/** Ten seconds of pointer events at about 60 per second, or twenty seconds of air-pen at 30 fps. A letter takes one to three seconds; the cap only stops a stuck pen-down from growing memory. */
export const MAX_STROKE_POINTS = 600;
/** In width units. 0.4% of the width is about 1.4 px on a 360 px phone canvas and 2.6 px at 640 px. It drops the repeated points of a held finger and sub-pixel jitter while keeping curve shape. Air fingertip jitter of 0.005 to 0.01 is still sampled, which normalisation and the App's checker tolerate. */
export const MIN_STROKE_POINT_DISTANCE = 0.004;
/** Width and height of the little ghost on a prompt token, in CSS pixels. Big enough to read its friendly face, small enough to sit beside the text on a 320 px screen. It is 32 so it fits inside the 40 px strip above the board frame (4 px gap each side, room for the 3 px bob) and is not clipped. */
export const PROMPT_GHOST_PX = 32;
/** How long a counter takes to slide, in ms. The brief: 150 ms. */
export const LOOK_BEAD_SLIDE_MS = 150;
/** Frame height in px at 1280x720. Every pixel size of the board scales by `frameHeight / LOOK_REF_FRAME_H_PX`, so the brief's numbers are exact at that size. */
export const LOOK_REF_FRAME_H_PX = 504;
/** Longest prompt text a token shows, in characters. A short sum such as "12 + 13" is 7; 40 fits a longer phrase on one line next to the ghost on a 320 px screen and stops a bad shape from filling the panel. */
export const PROMPT_MAX_CHARS = 40;

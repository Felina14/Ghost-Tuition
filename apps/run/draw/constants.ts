// Drawing the run (photo-run Req 4). Starting values from design.md; tuning points, to be set by looking at the road on a real screen.

/** Height of the horizon as a share of the stage height. 38% gives a pleasant road angle with room for the sky above. */
export const VANISH_Y_FRACTION = 0.38;
/** How fast things shrink with depth: scale = 1 / (1 + K * depth). At the far end of the road (depth 12) a sticker is about one fifth of its near size. */
export const PERSPECTIVE_K = 0.35;
/** Distance between lane centres at the near end, as a share of the stage width. 28% puts three lanes comfortably inside the stage. */
export const LANE_SPREAD = 0.28;
/** Opacity of the photo behind the road. The photo must stay recognisable but dim enough for the stickers and the road to read (theme.md dims the stage). */
export const BACKDROP_ALPHA = 0.6;
/** Height of the line the player stands on, as a share of the stage height. Near the bottom, with a little room under the feet. */
export const PLAYER_Y_FRACTION = 0.88;
/** Height of a sticker at the player's line, as a share of the stage height. 26% is big enough to read and small enough that three lanes of stickers do not crowd. */
export const STICKER_HEIGHT_FRACTION = 0.26;
/** Shortest time between two spoken announcements, in milliseconds. A screen reader cannot follow faster updates, so messages that arrive sooner are joined and held. */
export const LIVE_ANNOUNCE_MIN_MS = 1500;
/** Most messages joined into one announcement. Keeps a held-back announcement short enough to follow. */
export const LIVE_MAX_JOINED = 3;

// Hit feedback and captions (photo-run Req 4.8, 4.9).

/** How long the hit shake and flash last, in milliseconds. 400 ms is long enough to notice and short enough that two hits (at least 0.57 s apart) never overlap, so a flash never repeats faster than 3 per second. */
export const HIT_EFFECT_MS = 400;
/** Largest shake of the stage, in CSS pixels. 8 px is a clear nudge without hiding the lanes. Zero when motion is reduced. */
export const SHAKE_PX = 8;
/** Strongest opacity of the single hit flash. 0.35 is visible against any photo and still lets the road show through. Zero when motion is reduced. */
export const FLASH_ALPHA = 0.35;
/** How long a caption stays on screen, in milliseconds. About a second and a half is enough to read two or three words. */
export const CAPTION_MS = 1500;

// The safe-lane arrow (photo-run Req 5.3, 5.8).

/** How far ahead of the player the arrow stands, in road units. Close enough to read as "go here next", far enough not to sit under the hero. */
export const ARROW_Z = 2.4;
/** Blur of the glow around the arrow at the first level, in pixels. At most 12, as the theme asks, so the glow stays cheap to draw. */
export const ARROW_GLOW_BLUR = 10;
/** Opacity of the faint arrow at the second level. 0.4 is still easy to find for someone who looks for it, but clearly less help than the glowing one. */
export const ARROW_FAINT_ALPHA = 0.4;
/** Height of the arrow as a share of the stage height. */
export const ARROW_HEIGHT_FRACTION = 0.16;
/** The words that go with the arrow, so it is never colour alone. */
export const ARROW_LABEL = 'Safe lane';

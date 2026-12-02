import { ROAD_DEPTH } from '../game/constants';

// Drawing the run (photo-run Req 4). Starting values from design.md; tuning points, to be set by looking at the road on a real screen.

/** Height of the horizon as a share of the stage height. 38% gives a pleasant road angle with room for the sky above. */
export const VANISH_Y_FRACTION = 0.38;
/** How fast things shrink with depth: scale = 1 / (1 + K * depth). At the far end of the road (depth 12) a sticker is about one fifth of its near size. */
export const PERSPECTIVE_K = 0.35;
/** Distance between lane centres at the near end, as a share of the stage width. 28% puts three lanes comfortably inside the stage. */
export const LANE_SPREAD = 0.28;
/** Opacity of the photo behind the road. Full: the photo is the place the player runs in, and the melt, the ground and the road do the dimming (photo-run-polish Req 5). */
export const BACKDROP_ALPHA = 1;
/** Height of the line the player stands on, as a share of the stage height. Near the bottom, with a little room under the feet. */
export const PLAYER_Y_FRACTION = 0.88;
/** Height of a monster at the player's line, as a share of the stage height. From the brief: monsters are the biggest thing on the road so they are easy to see and to avoid. */
export const MONSTER_HEIGHT_FRACTION = 0.42;
/** Height of the hero at the player's line, as a share of the stage height. From the brief: a little smaller than a monster, so the hero reads as the one being chased. */
export const HERO_HEIGHT_FRACTION = 0.38;
/** Height of a treasure at the player's line, as a share of the stage height. From the brief: small, so it reads as a thing to grab and not as an obstacle. */
export const TREASURE_HEIGHT_FRACTION = 0.2;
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
/** Height of the arrow as a share of the stage height. 0.24 (it was 0.16): the brief asks for a larger arrow, still under the monster's 0.42 so it never looks like an obstacle. */
export const ARROW_HEIGHT_FRACTION = 0.24;
/** The words that go with the arrow, so it is never colour alone. */
export const ARROW_LABEL = 'Safe lane';

// The scene layers (photo-run-polish Req 5). Starting values from design.md; tuning points, to be judged by eye on a real screen.

/** How far below the horizon the photo band reaches, as a share of the stage height. From the brief: the band is hidden by the ground from the horizon down, so only the sky part shows, and the extra keeps the melt from showing a seam. */
export const PHOTO_BAND_BELOW_HORIZON = 0.2;
/** Where the melt gradient starts, as a share of the stage height from the horizon (negative is above it). From the brief: 12% above the horizon, so the photo fades out before it meets the ground. */
export const MELT_START = -0.12;
/** Where the melt gradient ends and the background is solid, as a share of the stage height from the horizon. From the brief: 8% below the horizon. */
export const MELT_END = 0.08;
/** Sideways shift of the photo for a lane of 1, in pixels. From the brief: a small shift that gives depth. The photo is drawn this much wider on each side, so its edge never shows. */
export const PARALLAX_PX = 14;
/** Lane units per second the eased lane moves towards the real lane. From the brief: about 16, so a lane change eases in 0.06 to 0.12 s. */
export const VISUAL_LANE_RATE = 16;
/** How far the road shape reaches below the stage, as a multiple of the stage height. 1.1 so no gap shows at the bottom edge, whatever the shake. */
export const ROAD_BELOW_BOTTOM = 1.1;
/** Depth, in road units, at which the road shape ends in the distance. 40 is far enough that the road meets the horizon with no visible flat end, since stickers appear at ROAD_DEPTH and the road must outlast them. */
export const ROAD_FAR_Z = 40;
/** Number of speed bands across the road. From the brief. */
export const SPEED_BAND_COUNT = 14;
/** Opacity of a speed band. From the brief: enough to read as motion, too little to read as a stripe. */
export const BAND_ALPHA = 0.045;
/** Depth between two speed bands, in road units: the bands are spaced evenly across ROAD_DEPTH, so the pattern repeats exactly after this distance. */
export const BAND_PERIOD_UNITS = ROAD_DEPTH / SPEED_BAND_COUNT;
/** Depth of one speed band, in road units. Half the spacing, so bands and gaps are about as wide. */
export const BAND_DEPTH_UNITS = BAND_PERIOD_UNITS / 2;
/** Width of a road edge line, in pixels. From the brief. */
export const ROAD_EDGE_PX = 6;
/** Opacity of the lane divider dashes. From the brief. */
export const DIVIDER_ALPHA = 0.55;
/** Width of a divider dash at the far end, in pixels. A thin line at the horizon, so the road keeps its depth. */
export const DIVIDER_FAR_PX = 1.5;
/** Width of a divider dash at the player's line, in pixels. Thicker near the player (brief), under the 6 px of the edge line so the edges stay the strongest lines. */
export const DIVIDER_NEAR_PX = 5;
/** Depth between two dashes of a divider, in road units. 1.5 gives about nine dashes in view, a rhythm the eye can follow at slow speed. */
export const DASH_PERIOD_UNITS = 1.5;
/** Length of one dash, in road units. Half the spacing. */
export const DASH_LENGTH_UNITS = DASH_PERIOD_UNITS / 2;
/** Depth where the dashes start, in road units. Negative: they run past the player's line to the bottom edge, so the dividers reach the bottom of the stage. */
export const DASH_NEAR_Z = -1.5;
/** Opacity of the ground shadow under every sticker. From the brief. */
export const SHADOW_ALPHA = 0.45;
/** Half the width of the shadow, as a share of the sticker's width. 0.45 makes it a little narrower than the sticker, so it reads as a shadow under it. */
export const SHADOW_RX_FRACTION = 0.45;
/** Height of the shadow over its width. 0.25 is a flat ellipse, as seen from a low angle. */
export const SHADOW_RY_RATIO = 0.25;
/** Blur of the amber glow around a treasure, in pixels. From the brief. Above the theme's 12 px note, but one sprite at a time; the FPS governor protects the frame rate. */
export const TREASURE_GLOW_BLUR = 24;
/** Height of the treasure's bob at the player's line, in pixels. A gentle 6 px. */
export const TREASURE_BOB_PX = 6;
/** Bob cycles per second of a treasure. 0.8 is slow and far under 3 flashes a second. */
export const TREASURE_BOB_HZ = 0.8;
/** Largest tilt of a swaying monster, in degrees. From the brief: a few degrees. */
export const MONSTER_SWAY_DEG = 4;
/** Sway cycles per second of a monster. 0.6 is slow and friendly. */
export const MONSTER_SWAY_HZ = 0.6;
/** Height of the hero's running bob at the player's line, in pixels. */
export const HERO_BOB_PX = 5;
/** Bob cycles per second of the hero. 2 reads as a run and stays under 3 per second. */
export const HERO_BOB_HZ = 2;
/** Largest lean of the hero towards the lane it moves to, in degrees. 10 is clear without looking like falling over. */
export const HERO_LEAN_DEG = 10;
/** Share of the road over which a sticker fades in at the far end. From the brief: the first tenth, so stickers never pop in. */
export const FADE_IN_FRACTION = 0.1;
/** Blink cycles per second of the hero while it cannot lose a life. 2 stays under 3 flashes a second. */
export const INVULN_BLINK_HZ = 2;
/** Opacity of the hero in the dim half of its blink. Half: clearly different, never invisible. */
export const INVULN_BLINK_ALPHA = 0.5;
/** Opacity of the hero while it cannot lose a life and motion is reduced: steady instead of blinking. */
export const INVULN_STEADY_ALPHA = 0.6;

// View-only effects, the heads-up display and the overlays (photo-run-polish Req 7, 8).

/** Sparks around a grabbed treasure. From the brief. */
export const SPARK_COUNT = 14;
/** How long a spark lives, in milliseconds. 600 ms is a quick burst, gone well before the next row at the slowest speed. */
export const SPARK_MS = 600;
/** How far a spark flies over its life, in pixels. 60 px spreads the burst around a treasure without reaching the next lane. */
export const SPARK_DIST_PX = 60;
/** Radius of one spark, in pixels. A small dot, so 14 of them read as a burst and not as a blob. */
export const SPARK_RADIUS_PX = 3;
/** How long a pop text lives, in milliseconds. 900 ms is long enough to read "+10 x3". */
export const POP_MS = 900;
/** How far a pop text rises over its life, in pixels. A clear rise in 0.9 s. Zero under reduced motion. */
export const POP_RISE_PX = 48;
/** Most pop texts on screen at once. Rows can come 0.57 s apart at the top speed, so pops may overlap; the oldest beyond this is dropped. */
export const MAX_POPS = 4;
/** Font size of a pop text, in pixels. The HUD size, so a pop reads like the score it adds to. */
export const POP_FONT_PX = 26;
/** Words of the hit pop. From the brief. */
export const OUCH_TEXT = 'Ouch!';
/** Points shown on a grab pop. The rules give TREASURE_POINTS for a treasure; the text says the same number. */
export const POP_POINTS_TEXT = '+10';
/** Streak from which a grab pop shows its count ("+10 x3"). From the brief. */
export const STREAK_SHOW_FROM = 3;
/** Font size of the heads-up text, in pixels. From the brief. */
export const HUD_FONT_PX = 26;
/** Width of the dark outline under the heads-up text, in pixels. From the brief: 6 px keeps bone-white text readable over any photo. */
export const HUD_OUTLINE_PX = 6;
/** Gap from the stage edge to the heads-up display, in pixels. The 16 px spacing token. */
export const HUD_MARGIN_PX = 16;
/** Size of one heart, in pixels. About the cap height of the 26 px text beside it. */
export const HEART_PX = 26;
/** Gap between two hearts, in pixels. */
export const HEART_GAP_PX = 8;
/** Width of the speed bar under the score, in pixels. Thin and short: a hint of speed, not a second score. */
export const SPEED_BAR_W = 120;
/** Height of the speed bar, in pixels. */
export const SPEED_BAR_H = 6;
/** Opacity of the dim overlay before and after a run. From the brief. */
export const OVERLAY_ALPHA = 0.62;
/** Font size of an overlay title, in pixels. Large display text, the size of a heading. */
export const OVERLAY_TITLE_PX = 48;
/** Title of the overlay before the run. From the brief. */
export const PRE_RUN_TITLE = 'Run, monster, run!';
/** Hint of the overlay before the run. From the brief. */
export const PRE_RUN_HINT = 'Press an arrow key or tap to start';
/** Title of the end overlay when lives ran out. From the brief. */
export const CAUGHT_TITLE = 'Caught!';
/** Title of the end overlay when the run was finished. From the brief. */
export const MADE_IT_TITLE = 'You made it!';
/** The third line of the end overlay, so the player knows how to go on (photo-run-polish Req 13: the generic Try again control is not drawn). The end overlay stays until a key or tap (Felina's review), then the next run is offered. Eight words keep the screen inside its word budget. */
export const TRY_AGAIN_HINT = 'Press an arrow key or tap to play again';
/** Share of the road, at the near end, where a monster is never drawn taller than the hero (Felina's review): at full size it covered the hero and you could not see yourself. 15% of the road is the last 1.8 road units, and the grace window behind the hero. */
export const MONSTER_CAP_ROAD_FRACTION = 0.15;
/** The countdown words on the road during "Ready... Go" (READY_S): "Ready..." first, then "Go!" for the last second. */
export const READY_WORD = 'Ready...';
/** The last word of the countdown, shown for GO_SHOW_S seconds just before the first row comes. */
export const GO_WORD = 'Go!';
/** Seconds "Go!" shows at the end of the countdown: one, so "Ready..." has the first two seconds. */
export const GO_SHOW_S = 1;

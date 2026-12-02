// Run rules (photo-run Req 3). Starting values from design.md; they are tuning points, expected to change after play-testing.

/** Number of lanes. Fixed by the brief: left, centre and right. */
export const LANES = 3;
/** Lives at the start of a run. Fixed by the brief. */
export const START_LIVES = 3;
/** Starting speed of level 1, in road units per second. A row is visible for ROAD_DEPTH / 3.5 = 3.4 s and arrives every ROW_SPACING / 3.5 = 2.3 s, so a first-time player has time to see it and 2 s between rows. At 6 (the old value) a row came every 1.33 s and all 3 lives were lost in about 6 s. */
export const SPEED_L1 = 3.5;
/** Starting speed of level 2: 1.3 times level 1, one clear step up. */
export const SPEED_L2 = 4.5;
/** Starting speed of level 3: the old slow value of 6, the first level that plays like the old game. */
export const SPEED_L3 = 6;
/** Starting speed of level 4: the old fast value of 9, 1.5 times level 3, so the last level is clearly faster without being unfair. */
export const SPEED_L4 = 9;
/** Speed gained per road unit run: about 2 units per second for every 100 units, so speed rises slowly. */
export const SPEED_GAIN_PER_UNIT = 0.02;
/** Highest speed, in units per second. Above this a row would give the player under one second to react, so the rise stops here. */
export const MAX_SPEED = 14;
/** Distance between two rows, in road units. At the slow base that is a new row about every 1.3 s, and a lane change is one key press, so every row is reachable. */
export const ROW_SPACING = 8;
/** How far ahead the road reaches, in road units. A new row appears at this depth and travels towards the player. */
export const ROAD_DEPTH = 12;
/** Depth at which a row counts as reaching the player. A little in front of zero so the hit lands while the sticker is still on screen. */
export const HIT_Z = 0.5;
/** Chance that a row also holds a treasure in a free lane. One half gives a treasure about every other row: rewarding but not dull. */
export const TREASURE_CHANCE = 0.5;
/** Points for grabbing one treasure. Ten is worth ten road units of running, so a treasure is a clear reward but a run without any still scores. */
export const TREASURE_POINTS = 10;
/** Points for each road unit run. One point per unit gives a steady score that grows even when no treasure is grabbed. */
export const SCORE_PER_UNIT = 1;
/** Longest time, in seconds, that one step may advance. 50 ms caps a tab stall: at the highest speed that is 0.7 units, far below the row spacing, so no row is skipped. */
export const MAX_STEP_DT = 0.05;
/** Rows Bones plays in the demo. Four rows take about five seconds: enough to show lane moves and a treasure, short enough to hold a child's attention. */
export const DEMO_ROWS = 4;
/** Rows in one run. Twelve rows last about 15 to 20 seconds at the slow base: short enough to finish and see the stars. */
export const RUN_GOAL_ROWS = 12;
/** Most hits a run may take and still count as clean. One mistake is allowed so a first slip does not cost the top result. */
export const CLEAN_MAX_HITS = 1;

// One life per monster and the first-time player (photo-run-polish Req 1, 2).

/** Seconds after a lost life in which a monster costs nothing. It is longer than the hit zone needs to pass the hero at MAX_SPEED (2 * HIT_Z / 14 = 0.07 s) and shorter than ROW_SPACING / MAX_SPEED = 0.57 s, so it never hides the next row's hit. */
export const INVULNERABLE_S = 0.5;
/** How long before a monster arrives the scripted first-time player reacts, in seconds. 0.8 s is a late reaction, slower than the 0.25 to 0.6 s of a typical player, so the pacing is tested against a slow first-time player. */
export const FIRST_TIME_REACTION_S = 0.8;
/** Seconds a first-time player must survive at level 1 (from the brief). Used by the pacing test. */
export const MIN_FIRST_TIME_SURVIVAL_S = 30;

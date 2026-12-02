// Run rules (photo-run Req 3). Starting values from design.md; they are tuning points, expected to change after play-testing.

/** Number of lanes. Fixed by the brief: left, centre and right. */
export const LANES = 3;
/** Lives at the start of a run. Fixed by the brief. */
export const START_LIVES = 3;
/** Starting speed, in road units per second, for levels 1 to 3. At a road depth of 12 a row takes about two seconds to arrive, slow enough for a child to see the arrow and move. */
export const BASE_SPEED_SLOW = 6;
/** Starting speed for level 4: 1.5 times the slow base, so the last level is clearly faster without being unfair. */
export const BASE_SPEED_FAST = 9;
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

import { LANE_SPREAD, PERSPECTIVE_K, PLAYER_Y_FRACTION, VANISH_Y_FRACTION } from './constants';

/** How big things look at a depth: 1 at the player, smaller further away, never below 0. */
export function projectScale(z: number): number {
  return 1 / (1 + PERSPECTIVE_K * Math.max(0, z));
}

/** Height of the horizon in a stage of height `h`. */
export function horizonY(h: number): number {
  return h * VANISH_Y_FRACTION;
}

/** Height of the line the player stands on. */
export function playerY(h: number): number {
  return h * PLAYER_Y_FRACTION;
}

/** The screen height of a thing standing on the road at depth `z`: on the player's line at depth 0, towards the horizon as it gets further. */
export function projectY(z: number, h: number): number {
  const horizon = horizonY(h);
  return horizon + (playerY(h) - horizon) * projectScale(z);
}

/** The screen x of a lane (-1, 0 or 1) at depth `z` in a stage of width `w`. Lane 0 is always the middle. */
export function laneX(lane: number, z: number, w: number): number {
  return w / 2 + lane * LANE_SPREAD * w * projectScale(z);
}

/** The screen x of the road's left and right edge at depth `z`: half a lane beyond the outer lanes. */
export function roadEdges(z: number, w: number): { readonly left: number; readonly right: number } {
  return { left: laneX(-1.5, z, w), right: laneX(1.5, z, w) };
}

/** Height of a sticker at depth `z`, in a stage of height `h`; `fraction` is its share of the stage height at the player's line. */
export function stickerHeight(z: number, h: number, fraction: number): number {
  return fraction * h * projectScale(z);
}

/** Like `projectScale` but also for depths a little in front of the player (down to just above `-1 / PERSPECTIVE_K`), where things grow and run off the bottom of the stage. */
export function scaleAhead(z: number): number {
  return 1 / (1 + PERSPECTIVE_K * Math.max(z, -0.9 / PERSPECTIVE_K));
}

/** The screen height of a thing on the road at depth `z`, also for `z` below 0 (past the player's line). */
export function yAhead(z: number, h: number): number {
  const horizon = horizonY(h);
  return horizon + (playerY(h) - horizon) * scaleAhead(z);
}

/** The screen x of a lane position (any number, so the eased lane too) at depth `z`, also for `z` below 0. */
export function xAhead(lane: number, z: number, w: number): number {
  return w / 2 + lane * LANE_SPREAD * w * scaleAhead(z);
}

/** The screen x of the road's left and right edge at depth `z`, also for `z` below 0. */
export function edgesAhead(z: number, w: number): { readonly left: number; readonly right: number } {
  return { left: xAhead(-1.5, z, w), right: xAhead(1.5, z, w) };
}

/** The depth whose screen height is `y` (the inverse of `yAhead`), for a point below the horizon. */
export function depthAtY(y: number, h: number): number {
  const horizon = horizonY(h);
  const s = (y - horizon) / (playerY(h) - horizon);
  return s > 0 ? (1 / s - 1) / PERSPECTIVE_K : Infinity;
}

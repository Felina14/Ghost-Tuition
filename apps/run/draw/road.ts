import { LANE_SPREAD, PERSPECTIVE_K, PLAYER_Y_FRACTION, STICKER_HEIGHT_FRACTION, VANISH_Y_FRACTION } from './constants';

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

/** Height of a sticker at depth `z`, in a stage of height `h`. */
export function stickerHeight(z: number, h: number): number {
  return STICKER_HEIGHT_FRACTION * h * projectScale(z);
}

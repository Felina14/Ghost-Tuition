import type { DrawSurface } from '../play/playfield';
import { ROAD_DEPTH } from '../game/constants';
import type { Cell, Row, RunState } from '../game/types';
import { bandPositions, dashPositions } from './bands';
import { withAlpha } from './color';
import {
  BACKDROP_ALPHA, BAND_ALPHA, BAND_DEPTH_UNITS, DASH_LENGTH_UNITS, DIVIDER_ALPHA, DIVIDER_FAR_PX, DIVIDER_NEAR_PX, FADE_IN_FRACTION, HERO_BOB_HZ, HERO_BOB_PX, HERO_HEIGHT_FRACTION,
  HERO_LEAN_DEG, MONSTER_CAP_ROAD_FRACTION, INVULN_BLINK_ALPHA, INVULN_BLINK_HZ, INVULN_STEADY_ALPHA, MELT_END, MELT_START, MONSTER_HEIGHT_FRACTION, MONSTER_SWAY_DEG, MONSTER_SWAY_HZ, PARALLAX_PX,
  PHOTO_BAND_BELOW_HORIZON, ROAD_BELOW_BOTTOM, ROAD_EDGE_PX, ROAD_FAR_Z, SHADOW_ALPHA, SHADOW_RX_FRACTION, SHADOW_RY_RATIO, TREASURE_BOB_HZ, TREASURE_BOB_PX, TREASURE_GLOW_BLUR,
  TREASURE_HEIGHT_FRACTION,
} from './constants';
import { coverRect } from './cover';
import { depthAtY, edgesAhead, horizonY, playerY, projectScale, scaleAhead, stickerHeight, xAhead, yAhead } from './road';
import type { Palette, RunAssets, RunView } from './types';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Opacity of a sticker at depth `z`: 0 at the far end of the road, 1 once it is FADE_IN_FRACTION of the road in. Pure. */
export function fadeIn(z: number): number {
  return clamp((ROAD_DEPTH - z) / (FADE_IN_FRACTION * ROAD_DEPTH), 0, 1);
}

/**
 * The drawn height of a monster at depth `z`: its share of the stage shrunk by depth, but within the last MONSTER_CAP_ROAD_FRACTION of the road
 * (and while it passes the hero in the grace window) never taller than the hero, so the hero is always seen. Pure.
 */
export function monsterHeight(z: number, h: number): number {
  const full = stickerHeight(z, h, MONSTER_HEIGHT_FRACTION);
  return z <= MONSTER_CAP_ROAD_FRACTION * ROAD_DEPTH ? Math.min(full, stickerHeight(0, h, HERO_HEIGHT_FRACTION)) : full;
}

/**
 * The drawn height of a monster sticker at depth `z`. Within the last MONSTER_CAP_ROAD_FRACTION of the road it is also scaled down, by one
 * factor for both sides (so it is never stretched), until it fits inside the hero's drawn width and height. Its width is then height * aspect. Pure.
 */
export function monsterDrawHeight(z: number, h: number, monster: { readonly width: number; readonly height: number }, hero: { readonly width: number; readonly height: number }): number {
  const height = monsterHeight(z, h);
  if (z > MONSTER_CAP_ROAD_FRACTION * ROAD_DEPTH || monster.width <= 0 || monster.height <= 0 || hero.height <= 0) return height;
  const heroH = stickerHeight(0, h, HERO_HEIGHT_FRACTION);
  const heroW = heroH * (hero.width / hero.height);
  return Math.min(height, heroW * (monster.height / monster.width));
}

/** Layer 1: the night background over the whole stage. */
export function fillBackground(s: DrawSurface, w: number, h: number, p: Palette): void {
  s.fillStyle = p.bg;
  s.fillRect(0, 0, w, h);
}

/**
 * Layer 2: the photo at `BACKDROP_ALPHA`, cover-fitted into the band from the top to the horizon plus PHOTO_BAND_BELOW_HORIZON of the
 * height only. It is drawn PARALLAX_PX wider on each side and shifted by PARALLAX_PX times the lane (a lane of -1 to 1), so its edge never shows.
 */
export function paintPhoto(s: DrawSurface, w: number, h: number, photo: ImageBitmap | null, view: RunView): void {
  if (!photo) return;
  const bandH = horizonY(h) + PHOTO_BAND_BELOW_HORIZON * h;
  const wide = w + 2 * PARALLAX_PX;
  const c = coverRect(photo.width, photo.height, wide, bandH);
  const lane = view.reducedMotion ? 0 : clamp(view.visualLane, -1, 1);
  s.save();
  s.beginPath();
  s.rect(0, 0, w, bandH);
  s.clip();
  s.globalAlpha = BACKDROP_ALPHA;
  s.drawImage(photo, c.sx, c.sy, c.sw, c.sh, -PARALLAX_PX + PARALLAX_PX * lane, 0, wide, bandH);
  s.restore();
}

/** Layer 3: the photo melts into the ground. A gradient from the clear background to the solid background, then solid background to the bottom. */
export function paintMelt(s: DrawSurface, w: number, h: number, p: Palette): void {
  const y0 = horizonY(h) + MELT_START * h;
  const y1 = horizonY(h) + MELT_END * h;
  const g = s.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, withAlpha(p.bg, 0));
  g.addColorStop(1, p.bg);
  s.fillStyle = g;
  s.fillRect(0, y0, w, y1 - y0);
  s.fillStyle = p.bg;
  s.fillRect(0, y1, w, h - y1);
}

/** Layer 4: the ground, from the horizon to the bottom, fading in at its top edge. */
export function paintGround(s: DrawSurface, w: number, h: number, p: Palette): void {
  const top = horizonY(h);
  // The ground fades in over the lower half of the melt (horizon to horizon + MELT_END), so the photo, the melt and the ground meet with no
  // hard line at the horizon (Felina's review).
  const solid = Math.min(1, (MELT_END * h) / Math.max(1, h - top));
  const g = s.createLinearGradient(0, top, 0, h);
  g.addColorStop(0, withAlpha(p.groundFar, 0));
  g.addColorStop(solid, p.groundFar);
  g.addColorStop(1, p.groundNear);
  s.fillStyle = g;
  s.fillRect(0, top, w, h - top);
}

/** Layer 5: the road, one opaque shape from the far end to below the bottom edge, so the photo and the ground never show through it. */
export function paintRoad(s: DrawSurface, w: number, h: number, p: Palette): void {
  const far = edgesAhead(ROAD_FAR_Z, w);
  const yFar = yAhead(ROAD_FAR_Z, h);
  const yNear = ROAD_BELOW_BOTTOM * h;
  const near = edgesAhead(depthAtY(yNear, h), w);
  const g = s.createLinearGradient(0, yFar, 0, yNear);
  g.addColorStop(0, p.roadFar);
  g.addColorStop(1, p.roadNear);
  s.save();
  s.globalAlpha = 1;
  s.fillStyle = g;
  s.beginPath();
  s.moveTo(far.left, yFar);
  s.lineTo(far.right, yFar);
  s.lineTo(near.right, yNear);
  s.lineTo(near.left, yNear);
  s.closePath();
  s.fill();
  s.restore();
}

/** One quad across the road between depth `zNear` and `zFar`, between the lane positions `a` and `b` (-1.5 and 1.5 are the road edges). */
function quad(s: DrawSurface, w: number, h: number, a: number, b: number, zNear: number, zFar: number): void {
  s.beginPath();
  s.moveTo(xAhead(a, zFar, w), yAhead(zFar, h));
  s.lineTo(xAhead(b, zFar, w), yAhead(zFar, h));
  s.lineTo(xAhead(b, zNear, w), yAhead(zNear, h));
  s.lineTo(xAhead(a, zNear, w), yAhead(zNear, h));
  s.closePath();
}

/**
 * Layer 6: SPEED_BAND_COUNT translucent white bands across the road, spaced evenly in depth and sliding towards the player as
 * `distance` grows. The caller passes `distance` 0 under reduced motion, so the bands stand still.
 */
export function paintBands(s: DrawSurface, w: number, h: number, p: Palette, distance: number): void {
  s.save();
  s.globalAlpha = BAND_ALPHA;
  s.fillStyle = p.line;
  for (const z of bandPositions(distance)) {
    quad(s, w, h, -1.5, 1.5, z, Math.min(z + BAND_DEPTH_UNITS, ROAD_FAR_Z));
    s.fill();
  }
  s.restore();
}

/** Layer 7: the amber road edges, and two lane dividers as white dashes that move with `distance` and get thicker near the player. */
export function paintLines(s: DrawSurface, w: number, h: number, p: Palette, distance: number): void {
  const far = edgesAhead(ROAD_FAR_Z, w);
  const yFar = yAhead(ROAD_FAR_Z, h);
  const yNear = ROAD_BELOW_BOTTOM * h;
  const near = edgesAhead(depthAtY(yNear, h), w);
  s.save();
  s.strokeStyle = p.edge;
  s.lineWidth = ROAD_EDGE_PX;
  s.lineCap = 'round';
  s.lineJoin = 'round';
  for (const [x0, x1] of [[far.left, near.left], [far.right, near.right]] as const) {
    s.beginPath();
    s.moveTo(x0, yFar);
    s.lineTo(x1, yNear);
    s.stroke();
  }
  s.globalAlpha = DIVIDER_ALPHA;
  s.strokeStyle = p.line;
  s.lineCap = 'butt';
  for (const lane of [-0.5, 0.5]) {
    for (const z of dashPositions(distance)) {
      const z1 = Math.min(z + DASH_LENGTH_UNITS, ROAD_DEPTH);
      s.lineWidth = DIVIDER_FAR_PX + (DIVIDER_NEAR_PX - DIVIDER_FAR_PX) * clamp(scaleAhead(z), 0, 1);
      s.beginPath();
      s.moveTo(xAhead(lane, z, w), yAhead(z, h));
      s.lineTo(xAhead(lane, z1, w), yAhead(z1, h));
      s.stroke();
    }
  }
  s.restore();
}

interface Standing {
  readonly x: number;
  readonly footY: number;
  readonly height: number;
  readonly alpha: number;
  /** Rotation about the feet, in degrees. 0: drawn without a rotation. */
  readonly rotateDeg: number;
  /** Lift above the ground, in pixels (a bob). */
  readonly lift: number;
  readonly glow: boolean;
}

/** A sticker standing on the road: a dark ground shadow first, then the picture (keeping its shape), rotated about its feet when asked. */
function paintStanding(s: DrawSurface, img: ImageBitmap, p: Palette, o: Standing): void {
  const sw = img.height > 0 ? o.height * (img.width / img.height) : o.height;
  const rx = sw * SHADOW_RX_FRACTION;
  s.save();
  s.globalAlpha = SHADOW_ALPHA * o.alpha;
  s.fillStyle = p.shadow;
  s.beginPath();
  s.ellipse(o.x, o.footY, rx, rx * SHADOW_RY_RATIO, 0, 0, TAU);
  s.fill();
  s.restore();
  s.save();
  s.globalAlpha = o.alpha;
  if (o.glow) {
    s.shadowColor = p.edge;
    s.shadowBlur = TREASURE_GLOW_BLUR;
  }
  if (o.rotateDeg !== 0) {
    s.translate(o.x, o.footY - o.lift);
    s.rotate(o.rotateDeg * RAD);
    s.drawImage(img, -sw / 2, -o.height, sw, o.height);
  } else {
    s.drawImage(img, o.x - sw / 2, o.footY - o.lift - o.height, sw, o.height);
  }
  s.restore();
}

const stickerFor = (cell: Cell, a: RunAssets): ImageBitmap | null => (cell === 'monster' ? a.monster : cell === 'treasure' ? a.treasure : null);

/** Layer 8: the rows from far to near. Treasure glows and bobs, monsters sway, and every sticker fades in over the first tenth of the road. */
export function paintRows(s: DrawSurface, w: number, h: number, rows: readonly Row[], a: RunAssets, p: Palette, view: RunView): void {
  const still = view.reducedMotion;
  for (const row of [...rows].sort((x, y) => y.z - x.z)) {
    const scale = projectScale(row.z);
    row.cells.forEach((cell, i) => {
      const img = stickerFor(cell, a);
      if (!img) return;
      const isTreasure = cell === 'treasure';
      const phase = view.timeS + row.id * 0.37;
      paintStanding(s, img, p, {
        x: xAhead(i - 1, row.z, w),
        footY: yAhead(row.z, h),
        height: isTreasure ? stickerHeight(row.z, h, TREASURE_HEIGHT_FRACTION) : monsterDrawHeight(row.z, h, a.monster ?? { width: 1, height: 1 }, a.hero),
        alpha: fadeIn(row.z),
        rotateDeg: still || isTreasure ? 0 : MONSTER_SWAY_DEG * Math.sin(TAU * MONSTER_SWAY_HZ * phase),
        lift: still || !isTreasure ? 0 : TREASURE_BOB_PX * scale * (0.5 + 0.5 * Math.sin(TAU * TREASURE_BOB_HZ * phase)),
        glow: isTreasure,
      });
    });
  }
}

/**
 * Layer 9: the hero at the eased lane. It bobs while running and leans towards the lane it is moving to. While it cannot lose a life
 * it blinks, or under reduced motion it is steadily dimmer.
 */
export function paintHero(s: DrawSurface, w: number, h: number, state: RunState, a: RunAssets, p: Palette, view: RunView): void {
  const still = view.reducedMotion;
  const moving = state.lane - view.visualLane;
  const bob = still ? 0 : HERO_BOB_PX * Math.abs(Math.sin(Math.PI * HERO_BOB_HZ * view.timeS));
  const lean = still ? 0 : clamp(moving, -1, 1) * HERO_LEAN_DEG;
  let alpha = 1;
  if (state.invulnerableFor > 0) alpha = still ? INVULN_STEADY_ALPHA : Math.floor(view.timeS * INVULN_BLINK_HZ * 2) % 2 === 0 ? 1 : INVULN_BLINK_ALPHA;
  paintStanding(s, a.hero, p, { x: xAhead(view.visualLane, 0, w), footY: playerY(h), height: stickerHeight(0, h, HERO_HEIGHT_FRACTION), alpha, rotateDeg: lean, lift: bob, glow: false });
}

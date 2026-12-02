import type { DrawSurface } from '../../../skeleton/index';
import { BACKDROP_ALPHA, LANE_SPREAD } from './constants';
import { arrowFor, paintArrow } from './arrow';
import { coverRect } from './cover';
import { NO_EFFECT } from './effects';
import type { HitEffect } from './effects';
import { horizonY, laneX, playerY, projectY, stickerHeight } from './road';
import type { GuideKind } from '../game/levels';
import type { Cell, Row, RunState } from '../game/types';

/** The pictures the painter draws. It reads them and never changes them; the game rules never see them (Req 3.10). */
export interface RunAssets {
  readonly photo: ImageBitmap | null;
  readonly hero: ImageBitmap;
  readonly monster: ImageBitmap;
  readonly treasure: ImageBitmap;
}

/** Colours, as CSS colour strings from the design tokens. */
export interface Palette {
  readonly bg: string;
  readonly road: string;
  readonly line: string;
  /** The colour of the hit flash. */
  readonly flash: string;
  /** The colour of the safe-lane arrow. Absent: the line colour. */
  readonly arrow?: string;
  /** The font of the arrow's words. Absent: the browser's sans-serif. */
  readonly font?: string;
}

/** Draws one sticker standing on the road at depth `z` in `lane`, keeping its shape. */
function drawSticker(s: DrawSurface, img: ImageBitmap, lane: number, z: number, w: number, h: number): void {
  const sh = stickerHeight(z, h);
  const sw = img.height > 0 ? sh * (img.width / img.height) : sh;
  s.drawImage(img, laneX(lane, z, w) - sw / 2, projectY(z, h) - sh, sw, sh);
}

const stickerFor = (cell: Cell, a: RunAssets): ImageBitmap | null => (cell === 'monster' ? a.monster : cell === 'treasure' ? a.treasure : null);

/**
 * Paints the run, back to front (Req 4.4, 4.5): the photo (cover-fitted and dimmed), the road with its lane lines, the rows
 * from far to near with their stickers scaled by depth, then the hero in its lane. The stickers keep their white outline
 * because the outline is part of the sticker picture. A hit may add a shake and a flash (`effect`, empty under reduced motion). Output only: it reads the state and never returns anything.
 */
export function paintRun(s: DrawSurface, w: number, h: number, state: RunState, a: RunAssets, p: Palette, effect: HitEffect = NO_EFFECT, guide: GuideKind = 'none'): void {
  s.save();
  if (effect.shakeX !== 0 || effect.shakeY !== 0) s.translate(effect.shakeX, effect.shakeY);
  s.fillStyle = p.bg;
  s.fillRect(0, 0, w, h);
  if (a.photo) {
    const c = coverRect(a.photo.width, a.photo.height, w, h);
    s.globalAlpha = BACKDROP_ALPHA;
    s.drawImage(a.photo, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h);
    s.globalAlpha = 1;
  }

  // The road is a triangle from the vanishing point down to the bottom edge, with lines between the lanes.
  const top = horizonY(h);
  const base = playerY(h);
  const tBottom = (h - top) / (base - top);
  const cx = w / 2;
  const half = 1.5 * LANE_SPREAD * w * tBottom;
  s.globalAlpha = 0.55;
  s.fillStyle = p.road;
  s.beginPath();
  s.moveTo(cx, top);
  s.lineTo(cx + half, h);
  s.lineTo(cx - half, h);
  s.closePath();
  s.fill();
  s.globalAlpha = 1;
  s.strokeStyle = p.line;
  s.lineWidth = 3;
  s.lineCap = 'round';
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    s.beginPath();
    s.moveTo(cx, top);
    s.lineTo(cx + k * LANE_SPREAD * w * tBottom, h);
    s.stroke();
  }

  // Rows from far to near, so nearer stickers cover farther ones.
  const rows: readonly Row[] = [...state.rows].sort((x, y) => y.z - x.z);
  for (const row of rows) {
    row.cells.forEach((cell, i) => {
      const img = stickerFor(cell, a);
      if (img) drawSticker(s, img, i - 1, row.z, w, h);
    });
  }
  drawSticker(s, a.hero, state.lane, 0, w, h);
  // The arrow, only from the levels that have one; from the third level nothing is drawn at all.
  const arrow = arrowFor(guide, state);
  if (arrow) paintArrow(s, w, h, arrow, { fill: p.arrow ?? p.line, outline: p.line, font: `700 16px ${p.font ?? 'sans-serif'}` });
  if (effect.flash > 0) {
    s.globalAlpha = effect.flash;
    s.fillStyle = p.flash;
    s.fillRect(0, 0, w, h);
    s.globalAlpha = 1;
  }
  s.restore();
}

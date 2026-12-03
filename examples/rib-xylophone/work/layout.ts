// The rib screen's rectangles and the bars' geometry. Pure and total: any viewport gives positive rectangles, so nothing scrolls.
// Wide (at least STAGE_WIDE_MIN_PX): Bones's head in the middle under the top bar with his bubble at its left, the rib board under his head covering most of the
// screen, and the bottom row at the foot. Narrow (a phone): Bones's head and his bubble in one row, then the board, then the bottom row.
import { LEAN_PAD_PX, LOOK_BAR_PX, LOOK_MARGIN_PX, LEAN_PHONE_TEACHER_PX, STAGE_WIDE_MIN_PX, bubbleFit } from '../../../skeleton/index';
import type { Rect, StageLayout, StageLayoutInput } from '../../../skeleton/index';
import { BAR_COUNT, BAR_HEIGHT_FRACTIONS, RIB_ACTION_ROW_PX, RIB_BUBBLE_CHROME_PX, RIB_BUBBLE_H_PX, RIB_BUBBLE_SIDE_PX, RIB_HEAD_OVERLAP_MAX_SHARE, RIB_HEAD_OVERLAP_PX, RIB_NARROW_PX, RIB_PHONE_ROW_PX, RIB_TEACHER_PX, RIB_TRAY_W_PX, RIB_WORK_MAX_W_PX } from '../constants';

const px = (v: number): number => Math.max(1, Math.round(v));
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: px(w), h: px(h) });

/** True when the rectangle lies inside the viewport. */
export const inside = (r: Rect, vw: number, vh: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh;

/** The slots of the rib screen for a viewport and the bubble's text. */
export function ribLayout(input: StageLayoutInput): StageLayout {
  const { vw, vh } = input;
  const bar = rect(0, 0, vw, LOOK_BAR_PX);
  const action = rect(0, vh - RIB_ACTION_ROW_PX, vw, RIB_ACTION_ROW_PX);
  const wide = vw >= STAGE_WIDE_MIN_PX;
  let teacher: Rect;
  let bubble: Rect;
  let side: Rect;
  let work: Rect;
  let tray: Rect;
  let fontPx: number;
  let fits: boolean;
  if (wide) {
    const t = Math.min(RIB_TEACHER_PX, (vh - LOOK_BAR_PX - RIB_ACTION_ROW_PX) / 2);
    teacher = rect((vw - t) / 2, LOOK_BAR_PX, t, t);
    const bx = LOOK_MARGIN_PX;
    const by = LOOK_BAR_PX + LEAN_PAD_PX;
    const bw = Math.max(1, teacher.x - LEAN_PAD_PX - bx);
    // The head reaches down into the board by 40 px, or less on a short screen, so it never covers a bar (see RIB_HEAD_OVERLAP_MAX_SHARE).
    const room = action.y - LEAN_PAD_PX / 4 - (teacher.y + teacher.h);
    const overlap = Math.max(0, Math.min(RIB_HEAD_OVERLAP_PX, Math.floor((RIB_HEAD_OVERLAP_MAX_SHARE * room) / (1 - RIB_HEAD_OVERLAP_MAX_SHARE))));
    const workTop = teacher.y + teacher.h - overlap;
    // The bubble grows for a long text but stops above the rib board, so it never covers a bar (a short screen gives a short bubble).
    const maxH = Math.max(1, workTop - LEAN_PAD_PX / 2 - by);
    const fit = bubbleFit(input.bubbleText, Math.max(1, bw - RIB_BUBBLE_SIDE_PX), Math.max(1, maxH - RIB_BUBBLE_CHROME_PX));
    bubble = rect(bx, by, bw, Math.min(maxH, Math.max(RIB_BUBBLE_H_PX, fit.heightPx + RIB_BUBBLE_CHROME_PX)));
    fontPx = fit.fontPx;
    fits = fit.fits;
    side = rect(teacher.x + teacher.w + LEAN_PAD_PX, by, vw - (teacher.x + teacher.w + LEAN_PAD_PX) - LOOK_MARGIN_PX, Math.min(RIB_BUBBLE_H_PX, maxH));
    const ww = Math.min(RIB_WORK_MAX_W_PX, vw - 2 * LEAN_PAD_PX);
    work = rect((vw - ww) / 2, workTop, ww, action.y - LEAN_PAD_PX / 4 - workTop);
    tray = rect(vw - RIB_TRAY_W_PX - LEAN_PAD_PX, LOOK_BAR_PX + LEAN_PAD_PX, RIB_TRAY_W_PX, action.y - LEAN_PAD_PX - (LOOK_BAR_PX + LEAN_PAD_PX));
  } else {
    const t = Math.min(LEAN_PHONE_TEACHER_PX, RIB_PHONE_ROW_PX);
    const y0 = LOOK_BAR_PX + LEAN_PAD_PX / 2;
    teacher = rect(LEAN_PAD_PX, y0, t, t);
    bubble = rect(LEAN_PAD_PX + t + LEAN_PAD_PX, y0, vw - 3 * LEAN_PAD_PX - t, RIB_PHONE_ROW_PX);
    side = bubble; // one message at a time, over the bubble, as on the other screens
    const fit = bubbleFit(input.bubbleText, Math.max(1, bubble.w - RIB_BUBBLE_SIDE_PX / 2), Math.max(1, bubble.h - RIB_BUBBLE_CHROME_PX));
    fontPx = fit.fontPx;
    fits = fit.fits;
    const workTop = y0 + RIB_PHONE_ROW_PX + LEAN_PAD_PX;
    work = rect(LEAN_PAD_PX, workTop, vw - 2 * LEAN_PAD_PX, action.y - LEAN_PAD_PX / 2 - workTop);
    tray = rect(0, y0, vw, vh - y0);
  }
  return {
    slots: { bar, work, teacher, bubble, action, tray, side },
    keepOut: [bar, work, teacher, bubble, action],
    bubbleFontPx: fontPx,
    bubbleFits: fits,
    workSize: { w: work.w, h: work.h },
  };
}

/** The bounding rectangle of Bones's head and the rib board: the play area the Look bar's 55% rule is about. */
export function playArea(layout: StageLayout): Rect {
  const { teacher, work } = layout.slots;
  const x = Math.min(teacher.x, work.x);
  const y = Math.min(teacher.y, work.y);
  return { x, y, w: Math.max(teacher.x + teacher.w, work.x + work.w) - x, h: Math.max(teacher.y + teacher.h, work.y + work.h) - y };
}

/** The ribcage picture needs this much of the work area's height above the bars and below them, as a share of the height. */
const ROW_MARGIN = 0.06;

/**
 * The rectangle of each bar (index 0 is bar 1) inside a work area of `w` by `h` px. One row of eight, bar 1 longest and bar 8 shortest, when the area is at least
 * `RIB_NARROW_PX` wide; two rows of four below that. Pure and total.
 */
export function barGeometry(w: number, h: number): readonly Rect[] {
  const W = Math.max(1, w);
  const H = Math.max(1, h);
  const rows = W < RIB_NARROW_PX ? 2 : 1;
  const cols = BAR_COUNT / rows;
  const gap = Math.max(6, Math.round(W * 0.016));
  const bw = Math.max(1, Math.min(110, Math.floor((W * 0.94 - (cols - 1) * gap) / cols)));
  const x0 = (W - (cols * bw + (cols - 1) * gap)) / 2;
  const rowH = (H * (1 - 2 * ROW_MARGIN)) / rows;
  const out: Rect[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const slotTop = H * ROW_MARGIN + row * rowH;
    const bh = Math.max(1, Math.floor(rowH * 0.92 * (BAR_HEIGHT_FRACTIONS[i] as number)));
    out.push({ x: Math.round(x0 + col * (bw + gap)), y: Math.round(slotTop + (rowH - bh) / 2), w: bw, h: bh });
  }
  return out;
}

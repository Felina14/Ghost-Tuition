// Every rectangle of a Look bar board screen (screens-look, design "Layout"). Pure and total: any viewport gives positive rectangles.
// Wide (at least STAGE_WIDE_MIN_PX): the frame is about 60% by 70% of the viewport at the left, Bones and his one bubble at its right.
// Narrow (a phone): Bones and the bubble sit in one row under the bar, then the value, the frame and the labels.
import {
  LEAN_PAD_PX,
  LEAN_PHONE_TEACHER_PX,
  LOOK_ACTION_ROW_PX,
  LOOK_BAR_PX,
  LOOK_BOARD_HEIGHT_FRACTION,
  LOOK_BOARD_WIDTH_FRACTION,
  LOOK_BUBBLE_H_PX,
  LOOK_LABEL_STRIP_PX,
  LOOK_MARGIN_PX,
  LOOK_READOUT_STRIP_PX,
  LOOK_READOUT_W_PX,
  LOOK_TEACHER_PX,
  STAGE_WIDE_MIN_PX,
} from '../constants';
import type { Rect } from './rect';

export interface LookLayout {
  readonly wide: boolean;
  readonly bar: Rect;
  /** The value above the frame, right-aligned to it. */
  readonly readout: Rect;
  readonly frame: Rect;
  /** The column line labels under the frame, as wide as the frame. */
  readonly labels: Rect;
  readonly teacher: Rect;
  readonly bubble: Rect;
  /** The bottom row: Check, the ask input and the Tools button. */
  readonly action: Rect;
  /** True when any rectangle leaves the viewport, which would make the page scroll. */
  readonly scrolls: boolean;
}

const px = (v: number): number => Math.max(1, Math.round(v));
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: px(w), h: px(h) });

export function lookLayout(vw: number, vh: number): LookLayout {
  const bar = rect(0, 0, vw, LOOK_BAR_PX);
  const action = rect(0, vh - LOOK_ACTION_ROW_PX, vw, LOOK_ACTION_ROW_PX);
  const zoneTop = LOOK_BAR_PX;
  const zoneH = Math.max(1, vh - LOOK_BAR_PX - LOOK_ACTION_ROW_PX);
  const wide = vw >= STAGE_WIDE_MIN_PX;
  let frame: Rect;
  let readout: Rect;
  let labels: Rect;
  let teacher: Rect;
  let bubble: Rect;

  if (wide) {
    const strips = LOOK_READOUT_STRIP_PX + LOOK_LABEL_STRIP_PX;
    const fh = px(Math.min(vh * LOOK_BOARD_HEIGHT_FRACTION, zoneH - strips));
    const fw = px(vw * LOOK_BOARD_WIDTH_FRACTION);
    const top = zoneTop + Math.max(0, (zoneH - strips - fh) / 2); // the readout strip starts here
    frame = rect(LOOK_MARGIN_PX, top + LOOK_READOUT_STRIP_PX, fw, fh);
    readout = rect(frame.x + frame.w - Math.min(LOOK_READOUT_W_PX, frame.w), top, Math.min(LOOK_READOUT_W_PX, frame.w), LOOK_READOUT_STRIP_PX);
    labels = rect(frame.x, frame.y + frame.h, frame.w, LOOK_LABEL_STRIP_PX);
    const colX = frame.x + frame.w + 2 * LEAN_PAD_PX;
    const colW = Math.max(1, vw - colX - LOOK_MARGIN_PX);
    bubble = rect(colX, frame.y, colW, LOOK_BUBBLE_H_PX);
    const size = px(Math.min(LOOK_TEACHER_PX, colW, Math.max(1, frame.h - LOOK_BUBBLE_H_PX - LEAN_PAD_PX)));
    teacher = rect(colX, bubble.y + bubble.h + LEAN_PAD_PX, size, size);
  } else {
    const tSize = LEAN_PHONE_TEACHER_PX;
    const rowTop = zoneTop + LEAN_PAD_PX / 2;
    teacher = rect(LEAN_PAD_PX, rowTop, tSize, tSize);
    bubble = rect(LEAN_PAD_PX + tSize + LEAN_PAD_PX, rowTop, vw - 3 * LEAN_PAD_PX - tSize, tSize);
    const readTop = rowTop + tSize + LEAN_PAD_PX / 2;
    const fh = px(vh - LOOK_ACTION_ROW_PX - readTop - LOOK_READOUT_STRIP_PX - LOOK_LABEL_STRIP_PX);
    readout = rect(vw - LEAN_PAD_PX - Math.min(LOOK_READOUT_W_PX, vw - 2 * LEAN_PAD_PX), readTop, Math.min(LOOK_READOUT_W_PX, vw - 2 * LEAN_PAD_PX), LOOK_READOUT_STRIP_PX);
    frame = rect(LEAN_PAD_PX, readTop + LOOK_READOUT_STRIP_PX, vw - 2 * LEAN_PAD_PX, fh);
    labels = rect(frame.x, frame.y + frame.h, frame.w, LOOK_LABEL_STRIP_PX);
  }

  const all = [bar, readout, frame, labels, teacher, bubble, action];
  const scrolls = all.some((r) => r.x < 0 || r.y < 0 || r.x + r.w > vw || r.y + r.h > vh);
  return { wide, bar, readout, frame, labels, teacher, bubble, action, scrolls };
}

// Every rectangle of a Look bar board screen (screens-look, design "Layout"). Pure and total: any viewport gives positive rectangles.
// Wide (at least STAGE_WIDE_MIN_PX): the frame is about 60% by 70% of the viewport at the left, Bones and his one bubble at its right.
// Narrow (a phone): Bones and the bubble sit in one row under the bar, then the value, the frame and the labels.
import { LEAN_PAD_PX, LEAN_PHONE_TEACHER_PX, LOOK_BAR_PX, LOOK_LABEL_STRIP_PX, LOOK_MARGIN_PX, LOOK_READOUT_STRIP_PX, LOOK_TEACHER_PX, STAGE_WIDE_MIN_PX } from '../../../skeleton/index';
import { LOOK_ACTION_ROW_PX, LOOK_BOARD_HEIGHT_FRACTION, LOOK_BOARD_WIDTH_FRACTION, LOOK_BUBBLE_CHROME_PX, LOOK_BUBBLE_H_PX, LOOK_BUBBLE_SIDE_PX, LOOK_CAMERA_MIN_PX, LOOK_DOCK_MIN_PX, LOOK_READOUT_W_PX, LOOK_TEACHER_MIN_PX } from '../board/constants';
import { bubbleFit } from '../../../skeleton/index';
import type { StageChrome, StageLayout, StageLayoutInput } from '../../../skeleton/index';
import type { Rect } from '../../../skeleton/index';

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
  /** The small corner camera, only while Air mode is on and only on a wide screen with room under Bones. Null otherwise (a phone has none). */
  readonly camera: Rect | null;
  /** The status dock (pause card, tracking banner, hint card) and the other short status lines: under Bones (and the camera) on a wide screen, over the bubble on a phone. Never over the frame. */
  readonly dock: Rect;
  /** Where the open Tools tray sits. It may cover Bones and the bubble, never the frame, its labels or the value. */
  readonly tray: Rect;
  /** True when any rectangle leaves the viewport, which would make the page scroll. */
  readonly scrolls: boolean;
}

const px = (v: number): number => Math.max(1, Math.round(v));
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: px(w), h: px(h) });

/** `airOn`: Air mode is on, so the corner camera has a place. Without it there is no camera rectangle. */
export function lookLayout(vw: number, vh: number, airOn = false): LookLayout {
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
  let camera: Rect | null = null;
  let dock: Rect;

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
    const camTop = teacher.y + teacher.h + LEAN_PAD_PX;
    // The camera leaves room under it for the status dock, so a tracking message always has a place.
    const camH = Math.min(Math.floor((colW * 3) / 4), labels.y + labels.h - camTop - LOOK_DOCK_MIN_PX - LEAN_PAD_PX);
    if (airOn && camH >= LOOK_CAMERA_MIN_PX) camera = rect(colX, camTop, Math.round((camH * 4) / 3), camH);
    const dockTop = (camera ? camera.y + camera.h : teacher.y + teacher.h) + LEAN_PAD_PX;
    dock = rect(colX, dockTop, colW, Math.max(1, labels.y + labels.h - dockTop));
  } else {
    // A phone: the value, the frame and its labels, then Bones and his bubble in one row above the action row.
    const tSize = LEAN_PHONE_TEACHER_PX;
    const readW = Math.min(LOOK_READOUT_W_PX, vw - 2 * LEAN_PAD_PX);
    readout = rect(vw - LEAN_PAD_PX - readW, zoneTop, readW, LOOK_READOUT_STRIP_PX);
    const fh = px(vh - LOOK_ACTION_ROW_PX - zoneTop - LOOK_READOUT_STRIP_PX - LOOK_LABEL_STRIP_PX - tSize - LEAN_PAD_PX);
    frame = rect(LEAN_PAD_PX, zoneTop + LOOK_READOUT_STRIP_PX, vw - 2 * LEAN_PAD_PX, fh);
    labels = rect(frame.x, frame.y + frame.h, frame.w, LOOK_LABEL_STRIP_PX);
    const rowTop = labels.y + labels.h + LEAN_PAD_PX / 2;
    teacher = rect(LEAN_PAD_PX, rowTop, tSize, tSize);
    bubble = rect(LEAN_PAD_PX + tSize + LEAN_PAD_PX, rowTop, vw - 3 * LEAN_PAD_PX - tSize, tSize);
    // A phone has no column to spare: the dock shows over the bubble (one message at a time), and the camera takes Bones's place.
    dock = bubble;
    if (airOn) camera = rect(teacher.x, teacher.y, teacher.w, Math.round((teacher.w * 3) / 4));
  }

  // The Tools tray is an overlay that never covers the frame: over the Bones column on a wide screen, over the Bones row and the action row on a phone.
  const tray = wide
    ? rect(bubble.x, bar.h + LEAN_PAD_PX, bubble.w, Math.max(1, action.y - LEAN_PAD_PX - (bar.h + LEAN_PAD_PX)))
    : rect(0, teacher.y, vw, vh - teacher.y);

  const all = [bar, readout, frame, labels, teacher, bubble, action, tray, ...(camera ? [camera] : [])];
  const scrolls = all.some((r) => r.x < 0 || r.y < 0 || r.x + r.w > vw || r.y + r.h > vh);
  return { wide, bar, readout, frame, labels, teacher, bubble, action, camera, dock, tray, scrolls };
}

export interface LookColumn {
  readonly bubble: Rect;
  readonly teacher: Rect;
  readonly dock: Rect;
  /** The bubble's font size, and whether the whole text fits at it (when not, the bubble scrolls inside itself). */
  readonly fontPx: number;
  readonly fits: boolean;
}

/**
 * The column beside the board for a given bubble text (Felina's review after task 6): the bubble grows so the whole text shows, taking the largest font that
 * fits; Bones moves down under it and shrinks if he must (never below `LOOK_TEACHER_MIN_PX`); the dock takes what is left. On a phone the bubble keeps its row
 * and only the font changes. Pure.
 */
export function lookColumn(l: LookLayout, text: string): LookColumn {
  const innerW = Math.max(1, l.bubble.w - LOOK_BUBBLE_SIDE_PX);
  if (!l.wide) {
    const fit = bubbleFit(text, innerW, Math.max(1, l.bubble.h - LOOK_BUBBLE_CHROME_PX));
    return { bubble: l.bubble, teacher: l.teacher, dock: l.dock, fontPx: fit.fontPx, fits: fit.fits };
  }
  const bottom = l.camera ? l.camera.y - LEAN_PAD_PX : l.labels.y + l.labels.h; // Bones and the bubble stay above the camera
  const maxText = Math.max(1, bottom - l.bubble.y - LEAN_PAD_PX - LOOK_TEACHER_MIN_PX - LOOK_BUBBLE_CHROME_PX);
  const fit = bubbleFit(text, innerW, maxText);
  const bubbleH = Math.max(l.bubble.h, Math.min(fit.heightPx, maxText) + LOOK_BUBBLE_CHROME_PX);
  const bubble = rect(l.bubble.x, l.bubble.y, l.bubble.w, bubbleH);
  const tTop = bubble.y + bubble.h + LEAN_PAD_PX;
  const size = px(Math.max(LOOK_TEACHER_MIN_PX, Math.min(LOOK_TEACHER_PX, bottom - tTop)));
  const teacher = rect(l.teacher.x, tTop, size, size);
  const dockTop = (l.camera ? l.camera.y + l.camera.h : teacher.y + teacher.h) + LEAN_PAD_PX;
  const dock = rect(l.dock.x, dockTop, l.dock.w, Math.max(1, l.labels.y + l.labels.h - dockTop));
  return { bubble, teacher, dock, fontPx: fit.fontPx, fits: fit.fits };
}

/**
 * The Look bar board screen as the generic `StageArt.layout` hook takes it (true-skeleton hook (a)): every slot, the ghosts' keep-out rectangles, the bubble's
 * font and the room of the work. Pure.
 */
export function lookStageLayout(input: StageLayoutInput): StageLayout {
  const l = lookLayout(input.vw, input.vh, false);
  const col = lookColumn(l, input.bubbleText);
  return {
    slots: {
      bar: l.bar,
      work: { x: l.frame.x, y: l.readout.y, w: l.frame.w, h: l.labels.y + l.labels.h - l.readout.y },
      teacher: col.teacher,
      bubble: col.bubble,
      action: l.action,
      tray: l.tray,
      side: col.dock,
    },
    // Ghosts stay off the top bar, the value, the board with its frame and labels, Bones and his bubble, and the bottom controls (screens-look review).
    keepOut: [l.bar, l.frame, l.readout, l.labels, col.teacher, col.bubble, l.action],
    bubbleFontPx: col.fontPx,
    bubbleFits: col.fits,
    workSize: { w: l.frame.w, h: l.frame.h },
  };
}

/** The chrome of the Look bar board screen as the generic `StageArt.chrome` hook takes it (true-skeleton hook (b)): Check, the board's click, and the tray rows. */
export const LOOK_STAGE_CHROME: StageChrome = {
  iconOnlyBar: true,
  primary: { label: 'Check', action: 'end-attempt' },
  trayRows: ['demo-controls', 'retry', 'typed-answer', 'pause', 'keys', 'motion'],
  sound: true,
};

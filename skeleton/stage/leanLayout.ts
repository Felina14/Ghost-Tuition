import {
  LEAN_ACTION_ROW_PX,
  LEAN_ASK_PX,
  LEAN_BAR_PX,
  LEAN_CAMERA_ASPECT,
  LEAN_CAMERA_MAX_FRACTION,
  LEAN_FEEDBACK_FRACTION,
  LEAN_PAD_PX,
  LEAN_PHONE_TEACHER_PX,
  LEAN_TEACHER_MAX_PX,
  LEAN_TEACHER_ROW_PX,
  LEAN_WIDE_CAMERA_COLUMN_FRACTION,
  LEAN_WIDE_TEACHER_FRACTION,
  STAGE_MAX_WIDTH_PX,
  STAGE_WIDE_MIN_PX,
  TEACHER_WIDE_FRACTION,
} from '../constants';
import type { Rect } from './rect';

export interface LeanInput {
  /** Viewport width in px. */
  readonly vw: number;
  /** Viewport height in px. */
  readonly vh: number;
  /** Whether Air mode is on, which is the only time the corner camera exists. */
  readonly airOn: boolean;
  /**
   * A minimal lesson (manifest `minimalChrome`): on a wide screen the work reaches down to the bottom margin, and the action row is only the
   * cell under Bones' column (it holds the Tools button, and the recap action at the end). The phone layout is unchanged. Absent: false.
   */
  readonly minimal?: boolean;
}

/** Every rectangle on a lean screen, in viewport pixels. */
export interface LeanLayout {
  /** True when Bones and the bubble stand beside the work (`vw >= STAGE_WIDE_MIN_PX`). */
  readonly wide: boolean;
  readonly bar: Rect;
  /** The Work_Rect: the board or canvas the learner works on. */
  readonly work: Rect;
  readonly teacher: Rect;
  /** The speech bubble slot. It also holds the result feedback and the ask control, below the prompt text. */
  readonly bubble: Rect;
  /** Where the result feedback ("Correct!") and the ask control sit: the lower part of the bubble slot (`LEAN_FEEDBACK_FRACTION`). Inside `bubble`. */
  readonly feedback: Rect;
  /** The ask control, the bottom `LEAN_ASK_PX` of `feedback`. Inside `feedback`. */
  readonly ask: Rect;
  /** The Primary_Action slot. With the phone corner camera on, it stops short of the camera. */
  readonly action: Rect;
  /** The corner camera, or null while Air mode is off. */
  readonly camera: Rect | null;
  /** Where the Tools_Tray opens. An overlay: it may cover Bones, the bubble, the camera and (phone) the action row, never the work. */
  readonly tray: Rect;
  /** Bottom edge of the lowest slot. Never above `vh`; equal to it by construction. */
  readonly contentHeight: number;
}

/** Vertical space in px kept above and below the corner camera inside the phone action row. Half of the 16 px the 72 px row has over a 56 px button. */
const ACTION_ROW_INSET_PX = 8;

/** The feedback and ask rectangles of a bubble slot: the lower part of it, the ask control at its bottom edge. */
function feedbackOf(bubble: Rect): { readonly feedback: Rect; readonly ask: Rect } {
  const h = Math.max(1, bubble.h * LEAN_FEEDBACK_FRACTION);
  const feedback: Rect = { x: bubble.x, y: bubble.y + bubble.h - h, w: bubble.w, h };
  const askH = Math.min(h, LEAN_ASK_PX);
  return { feedback, ask: { x: bubble.x, y: feedback.y + h - askH, w: bubble.w, h: askH } };
}

/** A size that is never below 1 px, so a tiny viewport still gives rectangles with an area. */
const pos = (n: number): number => Math.max(1, n);

/**
 * Where everything goes on a lean App screen (lean-ui design, "Rect and layout"). Pure and deterministic. It is the one
 * source for the no-scroll, corner-camera and ghost keep-out tests, and the CSS uses the same constants.
 * Total for any finite viewport; the sizes are only meaningful from 320x480 up.
 */
export function leanLayout(i: LeanInput): LeanLayout {
  const { vw, vh, airOn } = i;
  const minimal = i.minimal === true;
  const P = LEAN_PAD_PX;
  const B = LEAN_BAR_PX;
  const A = LEAN_ACTION_ROW_PX;
  const wide = vw >= STAGE_WIDE_MIN_PX;
  const cw = Math.min(vw, STAGE_MAX_WIDTH_PX);
  const x0 = (vw - cw) / 2;
  const mid = vh - B - A;
  const bar: Rect = { x: x0, y: 0, w: cw, h: B };
  const actionRow: Rect = { x: x0, y: vh - A, w: cw, h: A };

  if (wide) {
    const tw = Math.round(cw * TEACHER_WIDE_FRACTION);
    const work: Rect = { x: x0 + P, y: B + P, w: pos(cw - tw - 3 * P), h: pos(minimal ? vh - B - 2 * P : mid - 2 * P) };
    const col: Rect = { x: work.x + work.w + P, y: B + P, w: tw, h: pos(minimal ? vh - B - A - 3 * P : mid - 2 * P) };
    const cell: Rect = minimal ? { x: col.x, y: vh - P - A, w: tw, h: A } : actionRow;
    let camera: Rect | null = null;
    let rest = col.h;
    if (airOn) {
      const w = Math.floor(pos(Math.min(LEAN_CAMERA_MAX_FRACTION * vw, LEAN_CAMERA_MAX_FRACTION * vh * LEAN_CAMERA_ASPECT, col.w, LEAN_WIDE_CAMERA_COLUMN_FRACTION * col.h * LEAN_CAMERA_ASPECT)));
      const h = w / LEAN_CAMERA_ASPECT;
      camera = { x: col.x + col.w - w, y: col.y + col.h - h, w, h };
      rest = pos(col.h - h - P);
    }
    const side = pos(Math.min(col.w, LEAN_TEACHER_MAX_PX, LEAN_WIDE_TEACHER_FRACTION * rest));
    const teacher: Rect = { x: col.x, y: col.y, w: side, h: side };
    const bubble: Rect = { x: col.x, y: col.y + side + P, w: col.w, h: pos(rest - side - P) };
    return { wide, bar, work, teacher, bubble, ...feedbackOf(bubble), action: cell, camera, tray: col, contentHeight: vh };
  }

  const work: Rect = { x: x0 + P, y: B + P, w: pos(cw - 2 * P), h: pos(mid - LEAN_TEACHER_ROW_PX - 3 * P) };
  const rowY = work.y + work.h + P;
  const teacher: Rect = { x: x0 + P, y: rowY, w: LEAN_PHONE_TEACHER_PX, h: LEAN_PHONE_TEACHER_PX };
  const bubbleX = teacher.x + teacher.w + P;
  const bubble: Rect = { x: bubbleX, y: rowY, w: pos(x0 + cw - P - bubbleX), h: LEAN_TEACHER_ROW_PX };
  let camera: Rect | null = null;
  let action = actionRow;
  if (airOn) {
    const w = Math.floor(pos(Math.min(LEAN_CAMERA_MAX_FRACTION * vw, LEAN_CAMERA_MAX_FRACTION * vh * LEAN_CAMERA_ASPECT, (A - 2 * ACTION_ROW_INSET_PX) * LEAN_CAMERA_ASPECT)));
    const h = w / LEAN_CAMERA_ASPECT;
    camera = { x: x0 + cw - P - w, y: actionRow.y + (A - h) / 2, w, h };
    action = { x: actionRow.x, y: actionRow.y, w: pos(camera.x - P - actionRow.x), h: A };
  }
  const tray: Rect = { x: x0, y: rowY, w: cw, h: pos(vh - rowY) };
  return { wide, bar, work, teacher, bubble, ...feedbackOf(bubble), action, camera, tray, contentHeight: vh };
}

/**
 * The rectangles the drifting ghosts must keep off on a lean screen: the top bar (the title and its controls), the work, Bones, his bubble,
 * the action row, the corner camera when it is on, the tray while it is open, and the whole screen while a dialog such as the recap is open.
 * The same on every screen and every phase of an App, so a ghost never crosses the title or the work (lean-ui Req 5, photo-run-polish).
 */
export function leanKeepOut(l: LeanLayout, open: { readonly tray: boolean; readonly dialog: boolean; readonly vw: number; readonly vh: number }): readonly Rect[] {
  return [l.bar, l.work, l.teacher, l.bubble, l.action, ...(l.camera ? [l.camera] : []), ...(open.tray ? [l.tray] : []), ...(open.dialog ? [{ x: 0, y: 0, w: open.vw, h: open.vh }] : [])];
}

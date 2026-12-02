// Every rectangle of the Home screen (screens-look Req 3). Pure and total: any viewport gives positive rectangles inside it, so nothing scrolls.
// Wide: the title and its line at the top, then Bones beside two doors side by side (each about 360 by 300), the About link in a corner.
// Narrow (a phone): the title and the line, a small Bones beside the title, the two doors stacked and shrunk to fit.
import {
  HUB_ABOUT_W_PX,
  HUB_FOOT_PX,
  HUB_LINE_PX,
  HUB_SCHOOL_H_PX,
  HUB_SCHOOL_W_PX,
  HUB_TEACHER_W_PX,
  HUB_TITLE_PX,
  LEAN_PAD_PX,
  LEAN_PHONE_TEACHER_PX,
  LOOK_BAR_PX,
  LOOK_DOOR_GAP_PX,
  LOOK_DOOR_H_PX,
  LOOK_DOOR_W_PX,
  LOOK_HOME_TEACHER_PX,
  LOOK_MARGIN_PX,
  STAGE_WIDE_MIN_PX,
} from '../constants';
import type { Rect } from './rect';

export interface HubLayout {
  readonly wide: boolean;
  readonly bar: Rect;
  readonly title: Rect;
  readonly line: Rect;
  readonly teacher: Rect;
  readonly doors: readonly Rect[];
  readonly about: Rect;
  /** Where the crooked schoolhouse stands: on the ground left of Bones, fully on screen. Null when there is no room for it (a phone, a narrow window). */
  readonly school: Rect | null;
  readonly scrolls: boolean;
}

const px = (v: number): number => Math.max(1, Math.round(v));
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: px(w), h: px(h) });

/** `count` doors (two on the Hub). */
export function hubLayout(vw: number, vh: number, count = 2): HubLayout {
  const n = Math.max(1, count);
  const bar = rect(0, 0, vw, LOOK_BAR_PX);
  const wide = vw >= STAGE_WIDE_MIN_PX;
  const about = rect(vw - LOOK_MARGIN_PX - HUB_ABOUT_W_PX, vh - HUB_FOOT_PX + (HUB_FOOT_PX - 44) / 2, HUB_ABOUT_W_PX, 44);
  if (wide) {
    const title = rect(LOOK_MARGIN_PX, LOOK_BAR_PX + LEAN_PAD_PX, vw - 2 * LOOK_MARGIN_PX, HUB_TITLE_PX);
    const line = rect(title.x, title.y + title.h, title.w, HUB_LINE_PX);
    const top = line.y + line.h + LEAN_PAD_PX * 2;
    const room = { w: vw - 2 * LOOK_MARGIN_PX - HUB_TEACHER_W_PX - LOOK_MARGIN_PX, h: vh - HUB_FOOT_PX - top };
    // Doors at the brief's size when they fit, smaller in proportion when they do not.
    const k = Math.min(1, room.w / (n * LOOK_DOOR_W_PX + (n - 1) * LOOK_DOOR_GAP_PX), room.h / LOOK_DOOR_H_PX);
    const dw = LOOK_DOOR_W_PX * k;
    const dh = LOOK_DOOR_H_PX * k;
    const groupW = HUB_TEACHER_W_PX + LOOK_MARGIN_PX + n * dw + (n - 1) * LOOK_DOOR_GAP_PX;
    // The schoolhouse stands left of Bones when the row has room for it, and the whole row stays centred.
    const withSchool = HUB_SCHOOL_W_PX + LEAN_PAD_PX * 1.5 + groupW;
    const hasSchool = withSchool <= vw - 2 * LEAN_PAD_PX;
    const x0 = hasSchool ? (vw - withSchool) / 2 + HUB_SCHOOL_W_PX + LEAN_PAD_PX * 1.5 : (vw - groupW) / 2;
    const y0 = top + Math.max(0, (room.h - dh) / 2);
    // Bones stands on the doors' baseline, as tall as the brief asks, but never up into the title's line.
    const tTop = Math.max(top, y0 + dh - LOOK_HOME_TEACHER_PX);
    const teacher = rect(x0, tTop, HUB_TEACHER_W_PX, y0 + dh - tTop);
    const doors = Array.from({ length: n }, (_, i) => rect(x0 + HUB_TEACHER_W_PX + LOOK_MARGIN_PX + i * (dw + LOOK_DOOR_GAP_PX), y0, dw, dh));
    const sh = Math.min(HUB_SCHOOL_H_PX, y0 + dh - top);
    const school = hasSchool ? rect(x0 - LEAN_PAD_PX * 1.5 - HUB_SCHOOL_W_PX, y0 + dh - sh, (HUB_SCHOOL_W_PX * sh) / HUB_SCHOOL_H_PX, sh) : null;
    return finish({ wide, bar, title, line, teacher, doors, about, school }, vw, vh);
  }
  const t = LEAN_PHONE_TEACHER_PX;
  const teacher = rect(vw - LEAN_PAD_PX - t, LOOK_BAR_PX + LEAN_PAD_PX / 2, t, t);
  const title = rect(LEAN_PAD_PX, LOOK_BAR_PX + LEAN_PAD_PX / 2, vw - 3 * LEAN_PAD_PX - t, HUB_TITLE_PX * 0.75);
  const line = rect(LEAN_PAD_PX, title.y + title.h, title.w, HUB_LINE_PX * 1.5);
  const top = Math.max(line.y + line.h, teacher.y + teacher.h) + LEAN_PAD_PX;
  const each = (vh - HUB_FOOT_PX - top - (n - 1) * LEAN_PAD_PX) / n;
  const doors = Array.from({ length: n }, (_, i) => rect(LEAN_PAD_PX, top + i * (each + LEAN_PAD_PX), vw - 2 * LEAN_PAD_PX, each));
  return finish({ wide, bar, title, line, teacher, doors, about, school: null }, vw, vh);
}

function finish(l: Omit<HubLayout, 'scrolls'>, vw: number, vh: number): HubLayout {
  const all = [l.bar, l.title, l.line, l.teacher, l.about, ...l.doors, ...(l.school ? [l.school] : [])];
  return { ...l, scrolls: all.some((r) => r.x < 0 || r.y < 0 || r.x + r.w > vw || r.y + r.h > vh) };
}

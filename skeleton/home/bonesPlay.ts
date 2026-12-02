import { HOME_EYE_SHIFT_PX, HOME_HEAD_TURN_MAX_DEG, HOME_HEAD_TURN_REACH_PX, HOME_TRICK_MS, HOME_WAVE_RANGE_PX, LOOK_HOME_TEACHER_PX } from '../constants';
import { grow, type Rect } from '../stage/rect';
import { bonesSvg } from '../ui/characters/bones';
import { svgEl } from '../ui/dom';
import type { MotionGate } from './motionGate';
import type { Point } from './parallax';
import { HOME_CONTROL_NAMES } from './copy';
import { pickTrick, trickLine, type Trick } from './tricks';

function finite(p: Point, c: Point): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(c.x) && Number.isFinite(c.y);
}

/** Pure. Head turn in degrees toward the pointer: positive when the pointer is to the right of Bones, within ±`HOME_HEAD_TURN_MAX_DEG`. */
export function headAngle(pointer: Point, bonesCentre: Point): number {
  if (!finite(pointer, bonesCentre)) return 0;
  const t = Math.min(1, Math.max(-1, (pointer.x - bonesCentre.x) / HOME_HEAD_TURN_REACH_PX));
  return t * HOME_HEAD_TURN_MAX_DEG + 0;
}

/** Pure. Pupil offset in px toward the pointer, never longer than `HOME_EYE_SHIFT_PX`. */
export function eyeShift(pointer: Point, bonesCentre: Point): Point {
  if (!finite(pointer, bonesCentre)) return { x: 0, y: 0 };
  const dx = pointer.x - bonesCentre.x;
  const dy = pointer.y - bonesCentre.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x: 0, y: 0 };
  const len = HOME_EYE_SHIFT_PX * Math.min(1, dist / HOME_HEAD_TURN_REACH_PX);
  return { x: (dx / dist) * len, y: (dy / dist) * len };
}

/** Pure. True when the pointer is closer than `HOME_WAVE_RANGE_PX` to Bones. */
export function isNear(pointer: Point, bonesCentre: Point): boolean {
  if (!finite(pointer, bonesCentre)) return false;
  return Math.hypot(pointer.x - bonesCentre.x, pointer.y - bonesCentre.y) < HOME_WAVE_RANGE_PX;
}

// ---- The DOM part: Bones as one control, his tricks, and the speech bubble (home-alive Req 3) ----

/** The accessible name of Bones on the Home (Req 3.8). */
export const BONES_BUTTON_NAME: string = HOME_CONTROL_NAMES.bones;

/** Where Bones' head is inside his own box, as shares of its width and height: the skull centre of the 120 by 120 drawing is at (60, 44). */
const HEAD_SHARE = { x: 0.5, y: 44 / 120 };
/** The point the head turns about: the base of the neck (60, 80) of the drawing. */
const NECK = { x: 60, y: 80 };
/** Head turns are rounded to this many degrees before they are written, so a still pointer writes nothing. */
const HEAD_STEP_DEG = 0.25;

export interface BonesPlayDeps {
  readonly doc: Document;
  /** Random source for the trick and its line. `Math.random` in the browser, forced in tests. */
  readonly random: () => number;
  readonly gate: Pick<MotionGate, 'allowed' | 'subscribe'>;
  /** The device asks for less motion: draw Bones with no loop classes at all (the stylesheet also gates them). */
  readonly reducedMotion?: boolean;
  /** Receives the line the speech bubble shows. */
  readonly say: (line: string) => void;
  /** Called when a trick starts (the rattle sound is asked for here). */
  readonly onTrick?: (trick: Trick) => void;
}

export interface BonesPlay {
  /** The one control: a button around the drawing. */
  readonly element: HTMLButtonElement;
  /** Where Bones is on screen, so the head, eyes and wave can follow the pointer. `box` is his rectangle in px. */
  setBox(box: Rect): void;
  /** One frame: the pointer in px, or null when there is none. Writes only what changed. */
  update(pointer: Point | null): void;
  /** True while a trick animation runs. */
  running(): boolean;
  /** Stops any trick and puts the head, eyes and wave back to rest. */
  rest(): void;
  destroy(): void;
}

/** A top hat for the `hat` trick, drawn above the skull and hidden until the trick (home.css). Original SVG, token colours through classes. */
function hatGroup(doc: Document): SVGGElement {
  const hat = svgEl(doc, 'g', { 'data-part': 'hat', class: 'bones-hat' });
  hat.append(
    svgEl(doc, 'rect', { x: '45', y: '1', width: '30', height: '17', rx: '4', class: 'bones-hat-body' }),
    svgEl(doc, 'rect', { x: '45', y: '10', width: '30', height: '5', class: 'bones-hat-band' }),
    svgEl(doc, 'ellipse', { cx: '60', cy: '18', rx: '25', ry: '4.5', class: 'bones-hat-body' }),
  );
  return hat;
}

/**
 * Bones as one button: eyes and head follow the pointer, a wave when it is near, and on activation one of four tricks with a line in the bubble.
 * Decoration only: nothing here reads or writes a judgement (Req 3.9). Motion comes from the gate: with it off there is no follow, no wave and
 * no trick animation, and the line still shows (Req 9.4).
 */
export function createBonesPlay(deps: BonesPlayDeps): BonesPlay {
  const { doc, gate } = deps;
  const element = doc.createElement('button');
  element.type = 'button';
  element.className = 'bones-hub-bones';
  element.setAttribute('aria-label', BONES_BUTTON_NAME);
  const svg = bonesSvg(doc, { expression: 'happy', size: LOOK_HOME_TEACHER_PX, waving: true, ...(deps.reducedMotion !== undefined ? { reducedMotion: deps.reducedMotion } : {}) });
  svg.append(hatGroup(doc));
  element.append(svg);

  // The eyes sit in a wrapper so the pupil shift never fights the blink animation, which moves the eyes group itself.
  const eyes = svg.querySelector('[data-part="eyes"]');
  const eyeShift$ = svgEl(doc, 'g', { 'data-part': 'eye-shift' });
  if (eyes?.parentNode) {
    eyes.parentNode.insertBefore(eyeShift$, eyes);
    eyeShift$.append(eyes);
  }
  const head = svg.querySelector('[data-part="head"]');

  let box: Rect = { x: 0, y: 0, w: LOOK_HOME_TEACHER_PX, h: LOOK_HOME_TEACHER_PX };
  let angle = 0;
  let shift = '';
  let wave = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const centre = (): Point => ({ x: box.x + box.w * HEAD_SHARE.x, y: box.y + box.h * HEAD_SHARE.y });
  const stopTrick = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    element.classList.remove('bones-trick', 'bones-trick--spin', 'bones-trick--collapse', 'bones-trick--juggle', 'bones-trick--hat');
    delete element.dataset['trick'];
  };
  const rest = (): void => {
    stopTrick();
    angle = 0;
    shift = '';
    wave = false;
    head?.removeAttribute('transform');
    eyeShift$.removeAttribute('transform');
    delete element.dataset['wave'];
  };

  element.addEventListener('click', () => {
    // A trick that is still running is not started again (Req 3.6).
    if (timer !== null) return;
    const trick = pickTrick(deps.random);
    deps.say(trickLine(trick, deps.random));
    deps.onTrick?.(trick);
    if (!gate.allowed()) return; // no motion: the line is the whole answer
    element.classList.add('bones-trick', `bones-trick--${trick}`);
    element.dataset['trick'] = trick;
    timer = setTimeout(stopTrick, HOME_TRICK_MS);
  });
  const off = gate.subscribe((allowed) => {
    if (!allowed) rest();
  });

  return {
    element,
    setBox(b) {
      box = b;
    },
    update(pointer) {
      if (!gate.allowed()) return;
      const c = centre();
      const near = pointer !== null && isNear(pointer, c);
      if (near !== wave) {
        wave = near;
        if (near) element.dataset['wave'] = 'on';
        else delete element.dataset['wave'];
      }
      // A running trick owns the head.
      if (timer !== null) return;
      const a = pointer === null ? 0 : Math.round(headAngle(pointer, c) / HEAD_STEP_DEG) * HEAD_STEP_DEG;
      if (a !== angle) {
        angle = a;
        if (a === 0) head?.removeAttribute('transform');
        else head?.setAttribute('transform', `rotate(${a} ${NECK.x} ${NECK.y})`);
      }
      // The pupil offset is in px at the drawing's current size; the drawing's units are `box.w / 120` px.
      const unit = box.w > 0 ? box.w / 120 : 1;
      const e = pointer === null ? { x: 0, y: 0 } : eyeShift(pointer, c);
      const next = e.x === 0 && e.y === 0 ? '' : `translate(${(e.x / unit).toFixed(2)} ${(e.y / unit).toFixed(2)})`;
      if (next !== shift) {
        shift = next;
        if (next === '') eyeShift$.removeAttribute('transform');
        else eyeShift$.setAttribute('transform', next);
      }
    },
    running: () => timer !== null,
    rest,
    destroy() {
      off();
      rest();
    },
  };
}

// ---- The speech bubble of the Home. A div, not a paragraph (Req 12.2). ----

export interface HomeBubble {
  readonly element: HTMLElement;
  say(text: string): void;
  text(): string;
  /** Moves the bubble to a rectangle in px. */
  place(r: Rect): void;
}

/** The speech bubble beside Bones: `aria-live="polite"` so a screen reader hears each line, empty and invisible at rest (Req 3.7). */
export function createHomeBubble(doc: Document): HomeBubble {
  const element = doc.createElement('div');
  element.className = 'bones-hub-bubble';
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  element.dataset['empty'] = 'true';
  const text = doc.createElement('span');
  text.className = 'bones-hub-bubble-text';
  const tail = doc.createElement('span');
  tail.className = 'bones-hub-bubble-tail';
  tail.setAttribute('aria-hidden', 'true');
  element.append(text, tail);
  return {
    element,
    say(t) {
      text.textContent = t;
      if (t.trim() === '') element.dataset['empty'] = 'true';
      else delete element.dataset['empty'];
    },
    text: () => text.textContent ?? '',
    place(r) {
      element.style.left = `${r.x}px`;
      element.style.top = `${r.y}px`;
      element.style.width = `${r.w}px`;
      element.style.height = `${r.h}px`;
    },
  };
}

/** Width and height in px of the bubble beside Bones on a wide screen: two lines of the 22 px bubble text. */
const BUBBLE_W_PX = 300;
const BUBBLE_H_PX = 84;
/** Gap in px between the bubble and the things it must not cover. */
const BUBBLE_GAP_PX = 16;

/**
 * Pure. Where the bubble goes. Wide: above and to the left of Bones' head, clear of the first door. Narrow (a phone): in the strip at the bottom,
 * left of the About link. Always inside the screen and never over a door, the title or the About link.
 */
export function bubbleRect(vw: number, vh: number, wide: boolean, teacher: Rect, firstDoor: Rect | null, about: Rect): Rect {
  if (!wide) {
    // The bell's button sits at the left end of this strip on a phone, so the bubble starts after it.
    const x = BUBBLE_GAP_PX + 44 + BUBBLE_GAP_PX / 2;
    const w = Math.max(1, about.x - BUBBLE_GAP_PX - x);
    return { x, y: Math.max(0, about.y - 6), w, h: Math.min(about.h + 12, vh - Math.max(0, about.y - 6)) };
  }
  const right = firstDoor ? firstDoor.x - BUBBLE_GAP_PX : vw - BUBBLE_GAP_PX;
  const w = Math.min(BUBBLE_W_PX, Math.max(1, right - BUBBLE_GAP_PX));
  const x = Math.min(Math.max(BUBBLE_GAP_PX, teacher.x - BUBBLE_GAP_PX * 10), right - w);
  const y = Math.max(0, teacher.y - BUBBLE_H_PX - BUBBLE_GAP_PX);
  return { x: Math.max(0, x), y, w, h: BUBBLE_H_PX };
}

/** The bubble's rectangle grown by its tail, for keep-out lists. */
export function bubbleKeepOut(r: Rect): Rect {
  return grow(r, 4);
}

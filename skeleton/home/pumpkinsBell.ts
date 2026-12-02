import { HOME_BELL_RING_MS, HOME_DING_TEXT, HOME_DING_TEXT_MS, HOME_HIT_MIN_PX } from '../constants';
import type { Rect } from '../stage/rect';
import { HOME_CONTROL_NAMES } from './copy';
import type { MotionGate } from './motionGate';

/** The accessible name of the bell (Req 8.4). */
export const BELL_BUTTON_NAME: string = HOME_CONTROL_NAMES.bell;

export interface BellDeps {
  readonly doc: Document;
  readonly gate: Pick<MotionGate, 'allowed' | 'subscribe'>;
  /** The bell drawn in the scene. It swings (a class), or tilts and stays still without motion. */
  readonly bell: Element;
  /** Called on each ring (the bell sound is asked for here). */
  readonly onRing?: () => void;
}

export interface Bell {
  /** The wrapper: the button, and the "Ding" text. Place it with `place`. */
  readonly element: HTMLElement;
  readonly button: HTMLButtonElement;
  /** Puts the hit area (at least `HOME_HIT_MIN_PX` square) centred on a point in px. */
  place(centre: { x: number; y: number }): void;
  /** The wrapper's rectangle in px, for keep-out lists. */
  rect(): Rect;
  ringing(): boolean;
  destroy(): void;
}

/**
 * The bell on the schoolhouse tower: one button named "Ring the bell". Click, Enter and Space ring it (a button does this natively). With motion the
 * bell swings for `HOME_BELL_RING_MS`; without, it shows a fixed tilt and the text "Ding" for `HOME_DING_TEXT_MS`, so the ring is still seen (Req 8.5).
 */
export function createBell(deps: BellDeps): Bell {
  const { doc, gate, bell } = deps;
  const element = doc.createElement('div');
  element.className = 'bones-home-bell-wrap';
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'bones-home-bell-button';
  button.setAttribute('aria-label', BELL_BUTTON_NAME);
  const ding = doc.createElement('div');
  ding.className = 'bones-home-ding';
  ding.setAttribute('role', 'status');
  ding.setAttribute('aria-live', 'polite');
  element.append(button, ding);

  let box: Rect = { x: 0, y: 0, w: HOME_HIT_MIN_PX, h: HOME_HIT_MIN_PX };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dingTimer: ReturnType<typeof setTimeout> | null = null;

  const stop = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    bell.classList.remove('bones-home-bell--ring', 'bones-home-bell--tilt');
  };
  const clearDing = (): void => {
    if (dingTimer !== null) clearTimeout(dingTimer);
    dingTimer = null;
    ding.textContent = '';
  };

  button.addEventListener('click', () => {
    // A bell that is still swinging is not rung again.
    if (timer !== null) return;
    deps.onRing?.();
    if (gate.allowed()) {
      bell.classList.add('bones-home-bell--ring');
      timer = setTimeout(stop, HOME_BELL_RING_MS);
      return;
    }
    // No motion: a fixed tilt and the word, for a second.
    bell.classList.add('bones-home-bell--tilt');
    ding.textContent = HOME_DING_TEXT;
    if (dingTimer !== null) clearTimeout(dingTimer);
    timer = setTimeout(stop, HOME_DING_TEXT_MS);
    dingTimer = setTimeout(clearDing, HOME_DING_TEXT_MS);
  });
  const off = gate.subscribe((allowed) => {
    if (!allowed) stop();
  });

  return {
    element,
    button,
    place(c) {
      box = { x: c.x - HOME_HIT_MIN_PX / 2, y: c.y - HOME_HIT_MIN_PX / 2, w: HOME_HIT_MIN_PX, h: HOME_HIT_MIN_PX };
      element.style.left = `${box.x}px`;
      element.style.top = `${box.y}px`;
      element.style.width = `${box.w}px`;
      element.style.height = `${box.h}px`;
    },
    rect: () => box,
    ringing: () => timer !== null,
    destroy() {
      off();
      stop();
      clearDing();
      element.remove();
    },
  };
}

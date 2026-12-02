import { HOME_WALK_IN_MS } from '../constants';
import type { MotionGate } from './motionGate';

export interface WalkIn {
  /**
   * Walks into a door: with motion, the door zooms into its doorway for `HOME_WALK_IN_MS` and then `navigate` is called; without motion
   * `navigate` is called at once and nothing zooms. Returns false (and does nothing) while a walk is already under way.
   */
  walkIn(door: HTMLElement, navigate: () => void): boolean;
  /** Takes the zoom off again. Called when the page is shown again (the back button), so the Hub never returns zoomed. */
  clear(): void;
  walking(): boolean;
  destroy(): void;
}

export interface WalkInDeps {
  readonly gate: Pick<MotionGate, 'allowed'>;
  /** The window, for the `pageshow` event. */
  readonly win?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
}

/** The class on the door that zooms, and on the Hub that fades everything else. Both are styled in home.css, inside the motion gate. */
export const WALKING_DOOR_CLASS = 'bones-door--walking';
export const WALKING_HUB_CLASS = 'bones-hub--walking';

/** The short zoom into the doorway before an app opens (home-alive Req 5.8). */
export function createWalkIn(deps: WalkInDeps): WalkIn {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let active: HTMLElement | null = null;
  const clear = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (active) {
      active.classList.remove(WALKING_DOOR_CLASS);
      active.closest('li')?.classList.remove('bones-hub-door-item--walking');
      active.closest('.bones-hub')?.classList.remove(WALKING_HUB_CLASS);
      active.style.transformOrigin = '';
    }
    active = null;
  };
  deps.win?.addEventListener('pageshow', clear);
  return {
    walkIn(door, navigate) {
      if (active !== null) return false;
      if (!deps.gate.allowed()) {
        navigate();
        return true;
      }
      active = door;
      // Zoom about the middle of the doorway, so the opening is what fills the screen.
      const inside = door.querySelector('.bones-door-inside');
      if (inside) {
        const d = door.getBoundingClientRect();
        const i = inside.getBoundingClientRect();
        if (d.width > 0 && d.height > 0) door.style.transformOrigin = `${i.left + i.width / 2 - d.left}px ${i.top + i.height / 2 - d.top}px`;
      }
      door.classList.add(WALKING_DOOR_CLASS);
      door.closest('li')?.classList.add('bones-hub-door-item--walking');
      door.closest('.bones-hub')?.classList.add(WALKING_HUB_CLASS);
      timer = setTimeout(() => {
        timer = null;
        navigate();
      }, HOME_WALK_IN_MS);
      return true;
    },
    clear,
    walking: () => active !== null,
    destroy() {
      clear();
      deps.win?.removeEventListener('pageshow', clear);
    },
  };
}

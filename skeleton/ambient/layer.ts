import { AMBIENT_FRAME_MS, AMBIENT_GHOST_MAX, AMBIENT_GHOST_SIZE_PX } from '../constants';
import type { Rect } from '../stage/rect';
import { ghostSvg } from '../ui/characters/ghost';
import { h } from '../ui/dom';
import type { MotionState, MotionStore } from './motion';
import { initGhosts, stepGhosts, type Ghost } from './sprites';

/** The part of `window` the layer uses to schedule frames. */
export interface FrameHost {
  requestAnimationFrame(cb: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
}

export interface AmbientLayer {
  /** The layer root: `aria-hidden`, `pointer-events: none`, no focusable child. Mount it behind the screen content. */
  readonly element: HTMLElement;
  /**
   * The rectangles ghosts must stay out of: the work, Bones, the bubble, the camera, an open tray or dialog. Raw
   * rectangles: the sprite maths grows each by `AMBIENT_KEEP_OUT_MARGIN_PX`. A ghost inside one is moved or hidden at once.
   */
  setKeepOut(rects: readonly Rect[]): void;
  /** The area ghosts may drift in, normally the viewport. */
  setBounds(rect: Rect): void;
  /** Stops the loop and the listeners and removes the element. */
  destroy(): void;
}

/** Seed of the ghost layout. One fixed value keeps the static placement the same on every visit (and in tests). */
const AMBIENT_SEED = 1;

const FALLBACK_BOUNDS: Rect = { x: 0, y: 0, w: 1280, h: 720 };

/**
 * The drifting ghosts (lean-ui design, "Layer"). Cheap: inline SVG moved with `transform`, no layout reads in the loop,
 * a frame loop limited to `AMBIENT_FRAME_MS`. The loop runs only while motion is `on` and the tab is visible. While
 * motion is `off` the ghosts sit still at the static spots and no frame is ever scheduled (Req 5.5, 5.7).
 * `count` is capped at `AMBIENT_GHOST_MAX`.
 */
export function ambientLayer(doc: Document, win: FrameHost, motion: MotionStore, count: number): AmbientLayer {
  const element = h(doc, 'div', 'bones-ambient');
  element.setAttribute('aria-hidden', 'true');
  element.style.pointerEvents = 'none';

  const view = doc.defaultView;
  let bounds: Rect = view ? { x: 0, y: 0, w: view.innerWidth, h: view.innerHeight } : FALLBACK_BOUNDS;
  let keepOut: readonly Rect[] = [];
  const n = Math.min(Math.max(0, Math.floor(count)), AMBIENT_GHOST_MAX);
  let ghosts: readonly Ghost[] = [];
  const sprites: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    const s = h(doc, 'div', 'bones-ambient-ghost');
    s.append(ghostSvg(doc, { expression: 'happy', size: AMBIENT_GHOST_SIZE_PX, reducedMotion: true }));
    sprites.push(s);
    element.append(s);
  }

  const render = (): void => {
    ghosts.forEach((g, i) => {
      const s = sprites[i];
      if (!s) return;
      s.style.display = g.visible ? '' : 'none';
      s.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
    });
  };
  /** Puts every ghost back at its static spot: the still look, and the start of a drift. */
  const place = (): void => {
    ghosts = initGhosts(n, AMBIENT_SEED, bounds, keepOut);
    render();
  };

  let frame: number | null = null;
  let last: number | null = null;
  const stopLoop = (): void => {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    last = null;
  };
  const tick = (t: number): void => {
    frame = null;
    if (motion.get() !== 'on' || doc.visibilityState === 'hidden') {
      last = null;
      return;
    }
    if (last === null) last = t;
    if (t - last >= AMBIENT_FRAME_MS) {
      ghosts = stepGhosts(ghosts, t - last, bounds, keepOut);
      render();
      last = t;
    }
    frame = win.requestAnimationFrame(tick);
  };
  const startLoop = (): void => {
    if (frame !== null || n === 0) return;
    if (motion.get() !== 'on' || doc.visibilityState === 'hidden') return;
    last = null;
    frame = win.requestAnimationFrame(tick);
  };

  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden') stopLoop();
    else startLoop();
  };
  const onMotion = (s: MotionState): void => {
    if (s === 'on') {
      startLoop();
    } else {
      stopLoop();
      place();
    }
  };
  doc.addEventListener('visibilitychange', onVisibility);
  const unsubscribe = motion.subscribe(onMotion);

  place();
  startLoop();

  const refresh = (): void => {
    if (motion.get() === 'on') {
      // Moves or hides a ghost that is now inside a keep-out rectangle before the next frame (dt 0 moves nothing else).
      ghosts = stepGhosts(ghosts, 0, bounds, keepOut);
      render();
    } else {
      place();
    }
  };

  return {
    element,
    setKeepOut(rects) {
      keepOut = [...rects];
      refresh();
    },
    setBounds(rect) {
      bounds = rect;
      refresh();
    },
    destroy() {
      stopLoop();
      doc.removeEventListener('visibilitychange', onVisibility);
      unsubscribe();
      element.remove();
    },
  };
}

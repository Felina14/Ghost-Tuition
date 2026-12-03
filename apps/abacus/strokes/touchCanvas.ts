import type { Stroke } from '../../../skeleton/index';
import type { AttemptStore } from './attemptStore';
import { initialTouchState, stepTouch, type PointerInput, type TouchState } from './touch';

/**
 * The Touch_Canvas (Req 2.1 to 2.11). The pointer model is the pure reducer of task 4.1; this file connects it
 * to a canvas through two thin interfaces so tests need no real pointer or canvas: `PointerSource` (where
 * pointer events come from) and `TrailSurface` (where the trail is drawn).
 */

/** Pointer events for one element, already turned into the pure model's inputs. */
export interface PointerSource {
  /** Calls `handler` for every pointer event on the element. Returns an unsubscribe function. */
  onPointer(handler: (input: PointerInput) => void): () => void;
  /** CSS pixel width of the element now. Points are divided by it, so touch and air-pen share one unit. */
  width(): number;
  /** Keeps a pointer's events coming when the finger leaves the element, so a stroke can continue past the edge (Req 2.3). */
  capture(pointerId: number): void;
}

/** A place to draw the trail. Strokes are drawn from stroke data every time, so no pixels are ever read back or stored. */
export interface TrailSurface {
  clear(): void;
  /** `points` are in width units: multiply by the surface's pixel width to get pixels (y uses the same factor). */
  drawStroke(points: readonly { readonly x: number; readonly y: number }[]): void;
}

export interface TouchCanvasController {
  /** The session gate is Active (true) or not (false). Strokes in progress are discarded when it is not. */
  setActive(active: boolean): void;
  /** The stroke being drawn, or null. */
  open(): Stroke | null;
  /** Redraws the trail from the attempt buffer and the open stroke. Also called on every buffer change. */
  redraw(): void;
  /** Empties the buffer and the drawing (lesson end). */
  clear(): void;
  destroy(): void;
}

export interface TouchCanvasDeps {
  readonly source: PointerSource;
  readonly surface: TrailSurface;
  readonly store: AttemptStore;
  /** True when the gate is Active at start: for Apps with no camera it always is. */
  readonly initialActive: boolean;
  /** Called with each completed Stroke, for an Interpreter (Req 4.6). The stroke is also added to the buffer. */
  readonly onStroke?: (stroke: Stroke) => void;
}

export function createTouchCanvasController(deps: TouchCanvasDeps): TouchCanvasController {
  let state: TouchState = initialTouchState(deps.initialActive);

  const redraw = (): void => {
    deps.surface.clear();
    for (const s of deps.store.state().strokes) deps.surface.drawStroke(s.points);
    if (state.open !== null) deps.surface.drawStroke(state.open.stroke.points);
  };

  const unsubscribeStore = deps.store.subscribe(redraw);
  const unsubscribePointer = deps.source.onPointer((input) => {
    if (input.kind === 'down' && state.active && input.isPrimary) deps.source.capture(input.pointerId);
    const r = stepTouch(state, input, deps.source.width());
    state = r.state;
    if (r.delivered !== null) {
      deps.store.add(r.delivered); // redraws through the subscription
      deps.onStroke?.(r.delivered);
    } else redraw();
  });

  return {
    setActive(active) {
      state = stepTouch(state, { kind: 'gate', active }, deps.source.width()).state;
      redraw();
    },
    open: () => state.open?.stroke ?? null,
    redraw,
    clear() {
      state = initialTouchState(state.active);
      deps.store.clear();
      redraw();
    },
    destroy() {
      unsubscribePointer();
      unsubscribeStore();
      state = initialTouchState(state.active);
      deps.store.clear();
      deps.surface.clear();
    },
  };
}

// ---- Browser bindings -------------------------------------------------------------------------

type PointerLike = {
  readonly pointerId: number;
  readonly isPrimary: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
};
type MoveEvent = PointerLike & { getCoalescedEvents?: () => PointerLike[] };

const EVENT_KINDS = [
  ['pointerdown', 'down'],
  ['pointermove', 'move'],
  ['pointerup', 'up'],
  ['pointercancel', 'cancel'],
  ['lostpointercapture', 'lostcapture'],
] as const;

/** The real PointerSource for an element. Coordinates are CSS pixels from the element's top-left corner. */
export function createDomPointerSource(element: HTMLElement): PointerSource {
  return {
    onPointer(handler) {
      const listeners = EVENT_KINDS.map(([type, kind]) => {
        const listener = (event: Event): void => {
          const e = event as unknown as MoveEvent;
          const rect = element.getBoundingClientRect();
          const emit = (p: PointerLike): void =>
            handler({ kind, pointerId: p.pointerId, isPrimary: p.isPrimary, x: p.clientX - rect.left, y: p.clientY - rect.top, t: p.timeStamp });
          // A move event can carry several samples; using them all makes a smoother line (Req 2.2).
          const samples = kind === 'move' && typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
          if (samples.length > 0) samples.forEach(emit);
          else emit(e);
        };
        element.addEventListener(type, listener);
        return [type, listener] as const;
      });
      return () => listeners.forEach(([type, l]) => element.removeEventListener(type, l));
    },
    width: () => element.getBoundingClientRect().width,
    capture(pointerId) {
      try {
        element.setPointerCapture(pointerId);
      } catch {
        // A pointer that is already gone cannot be captured. The stroke then ends with its pointerup or cancel.
      }
    },
  };
}

/** Colours the trail uses. The trail is a solid rounded line; the learner accent from the shared tokens. */
export interface TrailColors {
  readonly line: string;
}

/** Draws on a 2D canvas. It never reads pixels back (no getImageData, toDataURL or toBlob) (Req 2.11). */
export function createCanvasSurface(canvas: HTMLCanvasElement, colors: TrailColors): TrailSurface {
  return {
    clear() {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
    drawStroke(points) {
      const ctx = canvas.getContext('2d');
      const first = points[0];
      if (!ctx || first === undefined) return;
      const w = canvas.width;
      ctx.save();
      ctx.strokeStyle = colors.line;
      ctx.fillStyle = colors.line;
      ctx.lineWidth = Math.max(4, w * 0.012);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (points.length === 1) {
        // A tap: a dot, so the learner sees where the finger touched.
        ctx.beginPath();
        ctx.arc(first.x * w, first.y * w, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(first.x * w, first.y * w);
        for (const p of points.slice(1)) ctx.lineTo(p.x * w, p.y * w);
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}

export interface TouchCanvasOptions {
  /** States what to write, for example "Write the letter here". It is the canvas's accessible name (Req 2.10). */
  readonly label: string;
  readonly store: AttemptStore;
  readonly initialActive: boolean;
  readonly colors: TrailColors;
  readonly onStroke?: (stroke: Stroke) => void;
  /** Backing size in pixels. The element scales with CSS. Defaults to a 4:3 canvas. */
  readonly pixelWidth?: number;
  readonly pixelHeight?: number;
  /**
   * Maps a point in CSS px from the canvas's top-left corner to the unit the reader wants (for example a board's own units, when the board is drawn
   * inside a larger frame). With it, points are delivered exactly as mapped (not divided by the width) and no trail is drawn, because the drawing
   * the canvas covers gives the response itself. Absent: width units and a drawn trail, as before.
   */
  readonly mapPoint?: (x: number, y: number) => { readonly x: number; readonly y: number };
}

export interface MountedTouchCanvas {
  readonly element: HTMLCanvasElement;
  readonly controller: TouchCanvasController;
}

/**
 * Creates the Touch_Canvas element: finger drawing never scrolls or zooms the page (`touch-action: none`, Req 2.6),
 * the canvas is in the Tab order with an accessible name and the shared focus outline (Req 2.10), and its
 * pointer events feed the controller. Writing is never the only way to answer: the typed-answer control sits next to it.
 */
export function mountTouchCanvas(doc: Document, root: HTMLElement, options: TouchCanvasOptions): MountedTouchCanvas {
  const element = doc.createElement('canvas');
  element.width = options.pixelWidth ?? 800;
  element.height = options.pixelHeight ?? 600;
  element.className = 'bones-touch-canvas';
  element.tabIndex = 0;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', options.label);
  element.style.touchAction = 'none';
  element.style.userSelect = 'none';
  element.style.setProperty('-webkit-user-select', 'none');
  root.append(element);
  const dom = createDomPointerSource(element);
  const map = options.mapPoint;
  const source: PointerSource = map
    ? {
        onPointer: (handler) =>
          dom.onPointer((input) => {
            if (input.kind === 'down' || input.kind === 'move' || input.kind === 'up') {
              const p = map(input.x, input.y);
              handler({ ...input, x: p.x, y: p.y });
            } else handler(input);
          }),
        width: () => 1,
        capture: (id) => dom.capture(id),
      }
    : dom;
  const controller = createTouchCanvasController({
    source,
    surface: map ? { clear: () => undefined, drawStroke: () => undefined } : createCanvasSurface(element, options.colors),
    store: options.store,
    initialActive: options.initialActive,
    ...(options.onStroke ? { onStroke: options.onStroke } : {}),
  });
  return { element, controller };
}

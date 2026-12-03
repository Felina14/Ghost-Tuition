import { PLAYFIELD_DEFAULT_MAX_WIDTH_PX, PLAYFIELD_MAX_DPR, STREAM_ASPECT_FALLBACK } from '../constants';

/**
 * The drawing calls an App may use on a playfield. It is a narrow slice of the 2D drawing context: output only, with no
 * handle on the canvas element, the page or any state, so an App's drawing can never change what a judge sees.
 */
export type DrawSurface = Pick<
  CanvasRenderingContext2D,
  | 'createLinearGradient' | 'ellipse' | 'rotate' | 'quadraticCurveTo'
  | 'save' | 'restore' | 'beginPath' | 'closePath' | 'moveTo' | 'lineTo' | 'arc' | 'rect' | 'fill' | 'stroke' | 'clip'
  | 'fillRect' | 'strokeRect' | 'clearRect' | 'fillText' | 'strokeText' | 'drawImage' | 'translate' | 'scale' | 'setLineDash'
  | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineCap' | 'lineJoin' | 'globalAlpha' | 'font' | 'textAlign' | 'textBaseline' | 'shadowBlur' | 'shadowColor'
>;

/** A key press the playfield passes on. `repeat` is true while a key is held down. */
export interface PlayfieldKey {
  readonly key: string;
  readonly repeat: boolean;
  readonly shift: boolean;
}

/** A tap or click, as a share of the playfield: x from 0 (left edge) to 1 (right edge), y from 0 (top) to 1 (bottom). */
export interface PlayfieldTap {
  readonly x: number;
  readonly y: number;
}

export interface PlayfieldHooks {
  /** Returns true when the key was used, so the page does not also scroll. */
  readonly onKey?: (key: PlayfieldKey) => boolean;
  readonly onTap?: (tap: PlayfieldTap) => void;
}

export interface PlayfieldOptions {
  /** The accessible name of the playfield. */
  readonly label: string;
  /** Text that says which keys and taps work. It names the playfield for screen readers (`aria-describedby`). */
  readonly hint: string;
  /** False keeps the hint for screen readers only, for a caller that says its keys elsewhere (for example in an info sheet or a tray). Absent: shown. */
  readonly hintVisible?: boolean;
  readonly hooks: PlayfieldHooks;
  /** Width over height. Defaults to the camera-box fallback of 4:3. */
  readonly aspect?: number;
  /**
   * Widest the playfield may be, in CSS pixels. Setting it also keeps the playfield within one screen: its width is then limited so
   * that its height fits its room: the height of the nearest size container (or the viewport) less `--bones-playfield-room`
   * (default `--bones-chrome-h`). Absent: 960 px wide and no height limit.
   */
  readonly maxWidth?: number;
  /** Replaced in tests. Default: the browser's frame scheduler. */
  readonly raf?: (cb: (nowMs: number) => void) => number;
  readonly caf?: (handle: number) => void;
}

export interface Playfield {
  readonly element: HTMLElement;
  /**
   * Gives the playfield an exact size in CSS pixels (the caller keeps the aspect). From then on its width and height no longer depend on the
   * page's CSS, so a playfield inside a box whose height is unknown to CSS is never zero or clipped.
   */
  setSize(width: number, height: number): void;
  /** Clears the surface and runs `draw` with the width and height in CSS pixels. Does nothing when there is no drawing context. */
  paint(draw: (surface: DrawSurface, width: number, height: number) => void): void;
  /** A colour from the design tokens (`bone`, `accent-warm`, ...). Falls back to the text colour when the token is unset. */
  token(name: string): string;
  /** Calls `frame(dtSeconds, nowMs)` once per animation frame until `stop`. The first call has dt 0. Frames are skipped while the page is hidden. */
  start(frame: (dtSeconds: number, nowMs: number) => void): void;
  stop(): void;
  focus(): void;
  destroy(): void;
}

/**
 * The width the playfield gets, in CSS pixels: the smaller of its maximum, the viewport width and (only when `fitHeight`) the width whose
 * height fits under the chrome. This is the same rule as the CSS in `STYLE`, written as a pure function so it can be tested without layout.
 */
export function playfieldWidth(o: { readonly maxWidth: number; readonly aspect: number; readonly viewportW: number; readonly viewportH: number; readonly chromeH: number; readonly fitHeight: boolean }): number {
  const byHeight = o.fitHeight ? Math.max(0, o.viewportH - o.chromeH) * o.aspect : Infinity;
  return Math.max(0, Math.min(o.maxWidth, o.viewportW, byHeight));
}

const STYLE = `
.playfield{position:relative;display:block;width:min(var(--playfield-max),100%,var(--playfield-by-height,100%));margin:0 auto;border-radius:var(--bones-radius-lg);background:var(--bones-surface);box-shadow:var(--bones-shadow-soft);overflow:hidden;color:var(--bones-bone);cursor:pointer}
.playfield canvas{display:block;width:100%;height:auto}
.playfield:focus-visible{outline:var(--bones-focus-width) solid var(--bones-focus-color);outline-offset:var(--bones-focus-offset)}
.playfield-hint{max-width:var(--playfield-max);margin:var(--bones-space-2) auto 0;color:var(--bones-text-muted);font-size:1rem}
.playfield-hint--sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
`;

let nextId = 0;

/**
 * A generic playing surface: one focusable stage with a 2D drawing surface, key and tap hooks, and a frame loop. It holds no
 * judging and names no App. Keys go to `onKey` (with `repeat` so a held key can be ignored), and a click or tap goes to
 * `onTap` with its place in the stage, so an App can tell the left half from the right half.
 */
export function createPlayfield(doc: Document, root: HTMLElement, options: PlayfieldOptions): Playfield {
  const raf = options.raf ?? ((cb: (nowMs: number) => void) => requestAnimationFrame(cb));
  const caf = options.caf ?? ((h: number) => cancelAnimationFrame(h));
  const aspect = options.aspect ?? STREAM_ASPECT_FALLBACK;

  const wrap = doc.createElement('div');
  const maxWidth = options.maxWidth !== undefined && options.maxWidth > 0 ? options.maxWidth : PLAYFIELD_DEFAULT_MAX_WIDTH_PX;
  wrap.style.setProperty('--playfield-max', `${maxWidth}px`);
  // The height limit is opt-in with `maxWidth`, so callers that pass neither keep their old size.
  // `100cqh` is the height of the nearest size container (the room the page gives the work area), or the small viewport height when there is
  // none, so the playfield never grows taller than its room and is never clipped. `--bones-playfield-room` is the room the caller keeps under it.
  if (options.maxWidth !== undefined) wrap.style.setProperty('--playfield-by-height', `calc((100cqh - var(--bones-playfield-room, var(--bones-chrome-h))) * ${aspect})`);
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const stage = doc.createElement('div');
  stage.className = 'playfield';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', options.label);
  const hint = doc.createElement('p');
  hint.className = options.hintVisible === false ? 'playfield-hint playfield-hint--sr' : 'playfield-hint';
  hint.id = `playfield-hint-${(nextId += 1)}`;
  hint.textContent = options.hint;
  stage.setAttribute('aria-describedby', hint.id);
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = 640;
  canvas.height = Math.round(640 / aspect);
  stage.append(canvas);
  wrap.append(style, stage, hint);
  root.append(wrap);

  const onKeydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (options.hooks.onKey?.({ key: e.key, repeat: e.repeat, shift: e.shiftKey })) e.preventDefault();
  };
  const onClick = (e: MouseEvent): void => {
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return;
    const clamp = (v: number): number => Math.min(1, Math.max(0, v));
    options.hooks.onTap?.({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
    stage.focus();
  };
  stage.addEventListener('keydown', onKeydown);
  stage.addEventListener('click', onClick);

  let handle: number | null = null;
  let last: number | null = null;

  const loop = (nowMs: number): void => {
    handle = raf(loop);
    if (doc.hidden) {
      last = null;
      return;
    }
    const dt = last === null ? 0 : Math.max(0, (nowMs - last) / 1000);
    last = nowMs;
    frame?.(dt, nowMs);
  };
  let frame: ((dtSeconds: number, nowMs: number) => void) | null = null;
  let fixed: { readonly w: number; readonly h: number } | null = null;

  return {
    element: wrap,
    setSize(width, height) {
      if (!(width > 0) || !(height > 0)) return;
      fixed = { w: Math.floor(width), h: Math.floor(height) };
      wrap.style.setProperty('--playfield-max', `${fixed.w}px`);
      stage.style.width = `${fixed.w}px`;
      stage.style.height = `${fixed.h}px`;
      canvas.style.width = `${fixed.w}px`;
      canvas.style.height = `${fixed.h}px`;
    },
    paint(draw) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // An exact size wins; otherwise the size the page laid out (jsdom reports 0, so 640 wide).
      const cssW = fixed?.w ?? (canvas.clientWidth || 640);
      const cssH = fixed?.h ?? Math.round(cssW / aspect);
      const dpr = Math.min(PLAYFIELD_MAX_DPR, doc.defaultView?.devicePixelRatio ?? 1);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      draw(ctx, cssW, cssH);
    },
    token(name) {
      const v = doc.defaultView?.getComputedStyle(stage).getPropertyValue(`--bones-${name}`).trim();
      return v && v.length > 0 ? v : 'currentColor';
    },
    start(f) {
      frame = f;
      last = null;
      if (handle === null) handle = raf(loop);
    },
    stop() {
      if (handle !== null) caf(handle);
      handle = null;
      frame = null;
    },
    focus: () => stage.focus(),
    destroy() {
      if (handle !== null) caf(handle);
      handle = null;
      frame = null;
      stage.removeEventListener('keydown', onKeydown);
      stage.removeEventListener('click', onClick);
      wrap.remove();
    },
  };
}

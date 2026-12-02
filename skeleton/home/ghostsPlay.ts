import { initGhosts, stepGhosts, type Ghost } from '../ambient/sprites';
import { ghostSvg } from '../ui/characters/ghost';
import { svgEl } from '../ui/dom';
import type { MotionGate } from './motionGate';
import { AMBIENT_GHOST_SIZE_PX, AMBIENT_GHOST_SPEED_PX_S, AMBIENT_KEEP_OUT_MARGIN_PX, HOME_BOO_TEXT, HOME_GHOSTS_MAX, HOME_GHOSTS_MIN, HOME_GHOST_FLEE_RANGE_PX, HOME_GHOST_FLEE_SPEED_PX_S, HOME_GHOST_POP_MS, HOME_GHOST_RESPAWN_TRIES } from '../constants';
import { grow, intersects, type Rect } from '../stage/rect';
import type { Point } from './parallax';

/**
 * Pure. One step of a ghost (its top-left point) away from the pointer. It moves only when the pointer is within
 * `HOME_GHOST_FLEE_RANGE_PX`; otherwise, or with no pointer, the point is returned unchanged.
 */
export function fleeStep(ghost: Point, pointer: Point | null, dtMs: number): Point {
  if (pointer === null || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return ghost;
  if (!Number.isFinite(dtMs) || dtMs <= 0) return ghost;
  const dx = ghost.x - pointer.x;
  const dy = ghost.y - pointer.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= HOME_GHOST_FLEE_RANGE_PX) return ghost;
  // Straight on top of the pointer: any direction is away. Use right.
  const ux = dist === 0 ? 1 : dx / dist;
  const uy = dist === 0 ? 0 : dy / dist;
  const step = (HOME_GHOST_FLEE_SPEED_PX_S * dtMs) / 1000;
  return { x: ghost.x + ux * step, y: ghost.y + uy * step };
}

function free(spot: Point, size: number, keepOut: readonly Rect[]): boolean {
  const box: Rect = { x: spot.x, y: spot.y, w: size, h: size };
  return keepOut.every((k) => !intersects(box, grow(k, AMBIENT_KEEP_OUT_MARGIN_PX)));
}

/**
 * Pure given `random`. Where a new ghost (top-left, `size` px square) appears: up to `HOME_GHOST_RESPAWN_TRIES` random
 * spots inside `bounds` that are outside every keep-out rectangle (grown by the ambient margin) and not `avoid`, then
 * the first free corner, then `null` (skip this respawn).
 */
export function respawnPosition(keepOut: readonly Rect[], bounds: Rect, random: () => number, avoid: Point, size: number = AMBIENT_GHOST_SIZE_PX): Point | null {
  const spanX = Math.max(0, bounds.w - size);
  const spanY = Math.max(0, bounds.h - size);
  const ok = (p: Point): boolean => !(p.x === avoid.x && p.y === avoid.y) && free(p, size, keepOut);
  for (let i = 0; i < HOME_GHOST_RESPAWN_TRIES; i += 1) {
    const p = { x: bounds.x + random() * spanX, y: bounds.y + random() * spanY };
    if (Number.isFinite(p.x) && Number.isFinite(p.y) && ok(p)) return p;
  }
  const corners: Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + spanX, y: bounds.y },
    { x: bounds.x, y: bounds.y + spanY },
    { x: bounds.x + spanX, y: bounds.y + spanY },
  ];
  return corners.find(ok) ?? null;
}

// ---- The DOM part: the Home's own ghosts, which flee the pointer and pop when clicked (home-alive Req 4) ----


export interface GhostFieldDeps {
  readonly doc: Document;
  readonly random: () => number;
  readonly gate: Pick<MotionGate, 'allowed'>;
  /** How many ghosts rest on the screen. Kept within `HOME_GHOSTS_MIN` to `HOME_GHOSTS_MAX`. */
  readonly count: number;
  /** Seed of the first static spots. */
  readonly seed: number;
  /** Called once per pop (the pop sound is asked for here). */
  readonly onPop?: () => void;
}

export interface GhostField {
  /** The layer root. It never takes the pointer itself: only the ghosts do. */
  readonly element: HTMLElement;
  /** The rectangles ghosts must stay out of. */
  setKeepOut(rects: readonly Rect[]): void;
  setBounds(rect: Rect): void;
  /** One frame while motion is allowed: drift, and flee from the pointer. */
  step(dtMs: number, pointer: Point | null): void;
  /** Ghosts on the screen now (a popping ghost is not counted until its replacement arrives). */
  count(): number;
  destroy(): void;
}


function ghostEl(doc: Document, size: number): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'bones-home-ghost';
  el.setAttribute('aria-hidden', 'true');
  el.append(ghostSvg(doc, { expression: 'happy', size, reducedMotion: true }));
  return el;
}

/** A small burst of bone-white circles and the text "boo", where a ghost was. Decorative: the live region says "boo" for screen readers. */
function puffEl(doc: Document, x: number, y: number, size: number): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'bones-home-puff';
  el.setAttribute('aria-hidden', 'true');
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 60 60', width: String(size + 16), height: String(size + 16), focusable: 'false' });
  for (const [cx, cy, r] of [[30, 30, 12], [14, 22, 7], [46, 20, 8], [18, 44, 6], [44, 42, 7]] as const) svg.append(svgEl(doc, 'circle', { cx: String(cx), cy: String(cy), r: String(r), class: 'bones-home-puff-dot' }));
  const label = doc.createElement('span');
  label.className = 'bones-home-boo';
  label.textContent = HOME_BOO_TEXT;
  el.append(svg, label);
  return el;
}

/**
 * The Home's ghosts. They drift (the same keep-out and bounds rules as the ambient ghosts), slip away from the pointer, and pop with a puff and a
 * "boo" when clicked; a new ghost then fades in somewhere else. Without motion they stay put, and a click replaces the ghost at once with no fade.
 */
export function createGhostField(deps: GhostFieldDeps): GhostField {
  const { doc, gate } = deps;
  const size = AMBIENT_GHOST_SIZE_PX;
  const n = Math.min(HOME_GHOSTS_MAX, Math.max(HOME_GHOSTS_MIN, Math.floor(deps.count)));
  const element = doc.createElement('div');
  element.className = 'bones-home-ghosts';
  const live = doc.createElement('div');
  live.className = 'bones-sr-only';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  element.append(live);

  let bounds: Rect = { x: 0, y: 0, w: doc.defaultView?.innerWidth ?? 1280, h: doc.defaultView?.innerHeight ?? 720 };
  let keepOut: readonly Rect[] = [];
  let nextId = 0;
  const items = new Map<number, { ghost: Ghost; el: HTMLElement }>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let liveTimer: ReturnType<typeof setTimeout> | null = null;

  const draw = (g: Ghost, el: HTMLElement): void => {
    el.style.display = g.visible ? '' : 'none';
    el.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
  };
  const add = (g: Ghost, fade: boolean): void => {
    const el = ghostEl(doc, size);
    if (fade) el.classList.add('bones-home-ghost--new');
    el.addEventListener('click', () => pop(g.id));
    items.set(g.id, { ghost: g, el });
    draw(g, el);
    element.append(el);
  };
  const spawn = (x: number, y: number, fade: boolean): void => {
    const angle = deps.random() * Math.PI * 2;
    add({ id: nextId++, x, y, vx: Math.cos(angle) * AMBIENT_GHOST_SPEED_PX_S, vy: Math.sin(angle) * AMBIENT_GHOST_SPEED_PX_S, size, phase: 0, visible: true }, fade);
  };
  const later = (fn: () => void, ms: number): void => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  function pop(id: number): void {
    const item = items.get(id);
    if (!item) return;
    items.delete(id);
    item.el.remove();
    const { x, y } = item.ghost;
    const puff = puffEl(doc, x, y, size);
    element.append(puff);
    live.textContent = HOME_BOO_TEXT;
    if (liveTimer !== null) clearTimeout(liveTimer);
    liveTimer = setTimeout(() => void (live.textContent = ''), HOME_GHOST_POP_MS * 3);
    deps.onPop?.();
    const motion = gate.allowed();
    const respawn = (): void => {
      // The new ghost also keeps clear of the ghosts already on screen, so two never land on top of each other.
      const others: Rect[] = [...items.values()].map(({ ghost }) => ({ x: ghost.x, y: ghost.y, w: ghost.size, h: ghost.size }));
      const spot = respawnPosition([...keepOut, ...others], bounds, deps.random, { x, y }, size);
      if (spot) spawn(spot.x, spot.y, motion);
    };
    // With motion the puff plays for `HOME_GHOST_POP_MS` and the new ghost then fades in. Without, the new ghost is there at once, and the
    // puff and its "boo" stay for the same time, so the pop is still seen.
    if (motion) later(respawn, HOME_GHOST_POP_MS);
    else respawn();
    later(() => puff.remove(), HOME_GHOST_POP_MS);
  }

  initGhosts(n, deps.seed, bounds, keepOut).forEach((g) => add({ ...g, id: nextId++ }, false));

  const redraw = (): void => items.forEach(({ ghost, el }) => draw(ghost, el));
  const settle = (): void => {
    // Moves or hides a ghost that is inside a keep-out rectangle, and nothing else (dt 0).
    items.forEach((item) => {
      const [g] = stepGhosts([item.ghost], 0, bounds, keepOut);
      if (g) item.ghost = g;
    });
    redraw();
  };

  return {
    element,
    setKeepOut(rects) {
      keepOut = [...rects];
      settle();
    },
    setBounds(rect) {
      bounds = rect;
      settle();
    },
    step(dtMs, pointer) {
      // Without motion the ghosts stay where they are, whatever calls this.
      if (!gate.allowed()) return;
      items.forEach((item) => {
        const [moved] = stepGhosts([item.ghost], dtMs, bounds, keepOut);
        if (!moved) return;
        // Flee from the pointer by the ghost's centre. A flee that would put the ghost inside a keep-out rectangle is not taken.
        const half = moved.size / 2;
        const c = fleeStep({ x: moved.x + half, y: moved.y + half }, pointer, dtMs);
        const fled: Ghost = { ...moved, x: c.x - half, y: c.y - half };
        const [checked] = stepGhosts([fled], 0, bounds, keepOut);
        item.ghost = checked && checked.visible && checked.x === fled.x && checked.y === fled.y ? fled : moved;
        draw(item.ghost, item.el);
      });
    },
    count: () => items.size,
    destroy() {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      if (liveTimer !== null) clearTimeout(liveTimer);
      element.remove();
    },
  };
}

import { AMBIENT_BOB_PX, AMBIENT_FRAME_MS, AMBIENT_GHOST_MAX, AMBIENT_GHOST_SIZE_PX, AMBIENT_GHOST_SPEED_PX_S, AMBIENT_KEEP_OUT_MARGIN_PX } from '../constants';
import { contains, grow, intersects, type Rect } from '../stage/rect';

/** One drifting ghost. `x` and `y` are the top-left of its square sprite, in viewport pixels. Plain data: no DOM. */
export interface Ghost {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Velocity in px per second. Its length is `AMBIENT_GHOST_SPEED_PX_S`. */
  readonly vx: number;
  readonly vy: number;
  readonly size: number;
  /** Bob phase in radians, for the layer's own animation. Not used by the checks. */
  readonly phase: number;
  /** False when there is no free room for this ghost. A hidden ghost is not drawn and is never checked. */
  readonly visible: boolean;
}

/** Longest `dt` one step accepts, in ms. Four frames: a slow frame or a hidden tab cannot jump a ghost over a keep-out rectangle. */
const MAX_STEP_MS = AMBIENT_FRAME_MS * 4;

/** Candidate spacing in px for placement scans: half a sprite, fine enough to find a gap and cheap to scan. */
const SCAN_STEP_PX = AMBIENT_GHOST_SIZE_PX / 2;

/** The rectangle used for every check: the sprite plus its bob on all sides (`AMBIENT_BOB_PX`), so the drawn ghost is always inside what was checked. */
export function ghostRect(g: Pick<Ghost, 'x' | 'y' | 'size'>): Rect {
  return grow({ x: g.x, y: g.y, w: g.size, h: g.size }, AMBIENT_BOB_PX);
}

function grownKeepOut(keepOut: readonly Rect[]): Rect[] {
  return keepOut.map((r) => grow(r, AMBIENT_KEEP_OUT_MARGIN_PX));
}

function isFree(sprite: Rect, bounds: Rect, ko: readonly Rect[]): boolean {
  const box = grow(sprite, AMBIENT_BOB_PX);
  return contains(bounds, box) && !ko.some((k) => intersects(box, k));
}

/** Every free sprite position on a coarse grid, in scan order (row by row). */
function freeCandidates(bounds: Rect, ko: readonly Rect[], size: number): Rect[] {
  const out: Rect[] = [];
  const x0 = bounds.x + AMBIENT_BOB_PX;
  const y0 = bounds.y + AMBIENT_BOB_PX;
  const x1 = bounds.x + bounds.w - size - AMBIENT_BOB_PX;
  const y1 = bounds.y + bounds.h - size - AMBIENT_BOB_PX;
  if (x1 < x0 || y1 < y0) return out;
  const axis = (a: number, b: number): number[] => {
    const v: number[] = [];
    for (let p = a; p < b; p += SCAN_STEP_PX) v.push(p);
    v.push(b);
    return v;
  };
  const xs = axis(x0, x1);
  for (const y of axis(y0, y1)) {
    for (const x of xs) {
      const r: Rect = { x, y, w: size, h: size };
      if (isFree(r, bounds, ko)) out.push(r);
    }
  }
  return out;
}

/**
 * Up to `count` sprite squares that lie inside `bounds` (with their bob), outside every keep-out rectangle grown by
 * `AMBIENT_KEEP_OUT_MARGIN_PX`, and clear of each other. Fewer, down to none, when no room is free (Req 5.4).
 * Spread over the free space, deterministic.
 */
export function staticSpots(count: number, bounds: Rect, keepOut: readonly Rect[], size: number): readonly Rect[] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  const cands = freeCandidates(bounds, grownKeepOut(keepOut), size);
  const picked: Rect[] = [];
  const apart = (r: Rect): boolean => picked.every((p) => !intersects(grow(p, AMBIENT_BOB_PX), grow(r, AMBIENT_BOB_PX)));
  for (let k = 0; k < n && picked.length < cands.length; k++) {
    const start = Math.floor(((k + 0.5) * cands.length) / n);
    for (let j = 0; j < cands.length; j++) {
      const c = cands[(start + j) % cands.length]!;
      if (apart(c)) {
        picked.push(c);
        break;
      }
    }
  }
  return picked;
}

/** A small seeded generator (mulberry32). No `Math.random`, so the same seed gives the same ghosts. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The first ghosts for a screen. `count` is capped at `AMBIENT_GHOST_MAX`. Every ghost gets a seeded drift direction and
 * bob phase. A ghost with no free spot is created hidden, so ids stay stable and it can return when room appears.
 */
export function initGhosts(count: number, seed: number, bounds: Rect, keepOut: readonly Rect[]): readonly Ghost[] {
  const n = Math.min(Math.max(0, Math.floor(count)), AMBIENT_GHOST_MAX);
  const rnd = seeded(seed);
  const spots = staticSpots(n, bounds, keepOut, AMBIENT_GHOST_SIZE_PX);
  const ghosts: Ghost[] = [];
  for (let id = 0; id < n; id++) {
    const angle = rnd() * Math.PI * 2;
    const phase = rnd() * Math.PI * 2;
    const spot = spots[id];
    ghosts.push({
      id,
      x: spot ? spot.x : bounds.x,
      y: spot ? spot.y : bounds.y,
      vx: Math.cos(angle) * AMBIENT_GHOST_SPEED_PX_S,
      vy: Math.sin(angle) * AMBIENT_GHOST_SPEED_PX_S,
      size: AMBIENT_GHOST_SIZE_PX,
      phase,
      visible: spot !== undefined,
    });
  }
  return ghosts;
}

/** The free candidate nearest to (x, y), or undefined when there is none. */
function nearestFree(bounds: Rect, ko: readonly Rect[], size: number, x: number, y: number): Rect | undefined {
  let best: Rect | undefined;
  let bestD = Infinity;
  for (const c of freeCandidates(bounds, ko, size)) {
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * Moves every ghost by its velocity for `dtMs` (clamped to `MAX_STEP_MS`). A move that would touch a grown keep-out
 * rectangle or leave the bounds is undone on the blocked axis and that velocity component is reflected. A ghost that is
 * already in a keep-out rectangle (after a resize or a tray opening) is moved to the nearest free spot, or hidden when
 * there is none; a hidden ghost returns at the nearest free spot when room appears. After every call each visible
 * ghost's `ghostRect` is inside `bounds` and outside every grown keep-out rectangle (Req 5.3, 5.4).
 */
export function stepGhosts(gs: readonly Ghost[], dtMs: number, bounds: Rect, keepOut: readonly Rect[]): readonly Ghost[] {
  const dt = Number.isFinite(dtMs) ? Math.min(Math.max(dtMs, 0), MAX_STEP_MS) / 1000 : 0;
  const ko = grownKeepOut(keepOut);
  return gs.map((g) => {
    const here = { x: g.x, y: g.y, w: g.size, h: g.size };
    if (!g.visible || !isFree(here, bounds, ko)) {
      const spot = nearestFree(bounds, ko, g.size, g.x, g.y);
      return spot ? { ...g, x: spot.x, y: spot.y, visible: true } : { ...g, visible: false };
    }
    const nx = g.x + g.vx * dt;
    const ny = g.y + g.vy * dt;
    const both: Rect = { x: nx, y: ny, w: g.size, h: g.size };
    if (isFree(both, bounds, ko)) return { ...g, x: nx, y: ny };
    const onlyX: Rect = { x: nx, y: g.y, w: g.size, h: g.size };
    if (isFree(onlyX, bounds, ko)) return { ...g, x: nx, vy: -g.vy };
    const onlyY: Rect = { x: g.x, y: ny, w: g.size, h: g.size };
    if (isFree(onlyY, bounds, ko)) return { ...g, y: ny, vx: -g.vx };
    return { ...g, vx: -g.vx, vy: -g.vy };
  });
}

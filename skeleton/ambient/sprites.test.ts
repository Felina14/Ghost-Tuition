import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AMBIENT_BOB_PX, AMBIENT_FRAME_MS, AMBIENT_GHOST_MAX, AMBIENT_GHOST_SIZE_PX, AMBIENT_HUB_GHOSTS, AMBIENT_KEEP_OUT_MARGIN_PX, AMBIENT_MAX_SPEED_PX_S, AMBIENT_STAGE_GHOSTS } from '../constants';
import { leanLayout } from '../stage/leanLayout';
import type { Rect } from '../stage/rect';
import { ghostRect, initGhosts, staticSpots, stepGhosts, type Ghost } from './sprites';

const EPS = 1e-6;
/** Independent reference: do the interiors overlap by more than a rounding error? */
function penetrates(a: Rect, b: Rect): boolean {
  return a.x + a.w > b.x + EPS && b.x + b.w > a.x + EPS && a.y + a.h > b.y + EPS && b.y + b.h > a.y + EPS;
}
function grown(r: Rect): Rect {
  return { x: r.x - AMBIENT_KEEP_OUT_MARGIN_PX, y: r.y - AMBIENT_KEEP_OUT_MARGIN_PX, w: r.w + 2 * AMBIENT_KEEP_OUT_MARGIN_PX, h: r.h + 2 * AMBIENT_KEEP_OUT_MARGIN_PX };
}
function box(g: Ghost): Rect {
  return { x: g.x - AMBIENT_BOB_PX, y: g.y - AMBIENT_BOB_PX, w: g.size + 2 * AMBIENT_BOB_PX, h: g.size + 2 * AMBIENT_BOB_PX };
}
function insideBounds(b: Rect, r: Rect): boolean {
  return r.x >= b.x - EPS && r.y >= b.y - EPS && r.x + r.w <= b.x + b.w + EPS && r.y + r.h <= b.y + b.h + EPS;
}

interface Scene {
  readonly bounds: Rect;
  readonly keepOutA: readonly Rect[];
  readonly keepOutB: readonly Rect[];
}

/** The keep-out rectangles of a lean screen: work, Bones, bubble, camera, the open tray and a dialog. */
function keepOutFor(vw: number, vh: number, airOn: boolean, trayOpen: boolean, dialog: Rect | null): Rect[] {
  const l = leanLayout({ vw, vh, airOn });
  return [l.work, l.teacher, l.bubble, ...(l.camera ? [l.camera] : []), ...(trayOpen ? [l.tray] : []), ...(dialog ? [dialog] : [])];
}

const rectIn = (vw: number, vh: number): fc.Arbitrary<Rect> =>
  fc.record({ x: fc.integer({ min: 0, max: vw - 40 }), y: fc.integer({ min: 0, max: vh - 40 }), w: fc.integer({ min: 40, max: vw }), h: fc.integer({ min: 40, max: vh }) });

const scene: fc.Arbitrary<Scene> = fc
  .record({ vw: fc.integer({ min: 320, max: 1920 }), vh: fc.integer({ min: 480, max: 1080 }), air: fc.boolean(), tray: fc.boolean(), air2: fc.boolean(), tray2: fc.boolean() })
  .chain((v) =>
    fc.tuple(fc.option(rectIn(v.vw, v.vh), { nil: null }), fc.option(rectIn(v.vw, v.vh), { nil: null })).map(([d1, d2]) => ({
      bounds: { x: 0, y: 0, w: v.vw, h: v.vh },
      keepOutA: keepOutFor(v.vw, v.vh, v.air, v.tray, d1),
      keepOutB: keepOutFor(v.vw, v.vh, v.air2, v.tray2, d2),
    })),
  );

const dts = fc.array(fc.oneof(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 5000 }), fc.constant(1e9), fc.constant(Number.NaN)), { minLength: 1, maxLength: 25 });

function expectValid(gs: readonly Ghost[], s: { bounds: Rect; keepOut: readonly Rect[] }): void {
  for (const g of gs) {
    if (!g.visible) continue;
    expect(insideBounds(s.bounds, box(g))).toBe(true);
    for (const k of s.keepOut) expect(penetrates(box(g), grown(k))).toBe(false);
  }
}

describe('ghostRect', () => {
  it('is the sprite plus the bob on every side', () => {
    expect(ghostRect({ x: 100, y: 50, size: 40 })).toEqual({ x: 94, y: 44, w: 52, h: 52 });
  });
});

describe('ghost placement and movement (P13, P14)', () => {
  it('never overlaps a keep-out rectangle or leaves the viewport, at the start, on every step and right after the list changes', () => {
    fc.assert(
      fc.property(scene, fc.integer({ min: 0, max: 2 ** 31 }), fc.integer({ min: 0, max: 6 }), dts, (s, seed, count, steps) => {
        let gs = initGhosts(count, seed, s.bounds, s.keepOutA);
        expectValid(gs, { bounds: s.bounds, keepOut: s.keepOutA });
        let list = s.keepOutA;
        steps.forEach((dt, i) => {
          if (i === Math.floor(steps.length / 2)) list = s.keepOutB;
          gs = stepGhosts(gs, dt, s.bounds, list);
          expectValid(gs, { bounds: s.bounds, keepOut: list });
        });
      }),
    );
  });

  it('keeps the count within the limits and hides a ghost only when no spot is free', () => {
    fc.assert(
      fc.property(scene, fc.integer({ min: 0, max: 2 ** 31 }), fc.integer({ min: 0, max: 8 }), (s, seed, count) => {
        const gs = initGhosts(count, seed, s.bounds, s.keepOutA);
        const want = Math.min(count, AMBIENT_GHOST_MAX);
        const visible = gs.filter((g) => g.visible).length;
        expect(gs.length).toBe(want);
        expect(visible).toBeLessThanOrEqual(want);
        expect(visible).toBeLessThanOrEqual(AMBIENT_GHOST_MAX);
        expect(visible).toBe(staticSpots(want, s.bounds, s.keepOutA, AMBIENT_GHOST_SIZE_PX).length);
        if (visible === 0 && want > 0) expect(staticSpots(1, s.bounds, s.keepOutA, AMBIENT_GHOST_SIZE_PX)).toHaveLength(0);
      }),
    );
  });

  it('keeps every speed at the ghost speed, under the hard cap, through any steps', () => {
    fc.assert(
      fc.property(scene, fc.integer({ min: 0, max: 2 ** 31 }), dts, (s, seed, steps) => {
        let gs = initGhosts(AMBIENT_HUB_GHOSTS, seed, s.bounds, s.keepOutA);
        for (const dt of steps) {
          gs = stepGhosts(gs, dt, s.bounds, s.keepOutA);
          for (const g of gs) {
            const v = Math.hypot(g.vx, g.vy);
            expect(v).toBeLessThanOrEqual(AMBIENT_MAX_SPEED_PX_S);
            expect(v).toBeGreaterThan(0);
          }
        }
      }),
    );
  });

  it('gives the same result for the same seed', () => {
    fc.assert(
      fc.property(scene, fc.integer({ min: 0, max: 2 ** 31 }), dts, (s, seed, steps) => {
        const run = (): readonly Ghost[] => steps.reduce((gs, dt) => stepGhosts(gs, dt, s.bounds, s.keepOutA), initGhosts(AMBIENT_STAGE_GHOSTS, seed, s.bounds, s.keepOutA));
        expect(run()).toEqual(run());
      }),
    );
  });

  it('returns static spots inside the bounds, outside every grown keep-out rectangle and clear of each other', () => {
    fc.assert(
      fc.property(scene, fc.integer({ min: 0, max: 8 }), (s, count) => {
        const spots = staticSpots(count, s.bounds, s.keepOutA, AMBIENT_GHOST_SIZE_PX);
        expect(spots.length).toBeLessThanOrEqual(count);
        spots.forEach((p, i) => {
          const b = { x: p.x - AMBIENT_BOB_PX, y: p.y - AMBIENT_BOB_PX, w: p.w + 2 * AMBIENT_BOB_PX, h: p.h + 2 * AMBIENT_BOB_PX };
          expect(insideBounds(s.bounds, b)).toBe(true);
          for (const k of s.keepOutA) expect(penetrates(b, grown(k))).toBe(false);
          spots.slice(i + 1).forEach((q) => expect(penetrates(b, { x: q.x - AMBIENT_BOB_PX, y: q.y - AMBIENT_BOB_PX, w: q.w + 2 * AMBIENT_BOB_PX, h: q.h + 2 * AMBIENT_BOB_PX })).toBe(false));
        });
      }),
    );
  });

  it('finds no spot when a keep-out rectangle covers everything, and brings a hidden ghost back when it clears', () => {
    const bounds: Rect = { x: 0, y: 0, w: 800, h: 600 };
    const all: Rect[] = [{ x: 0, y: 0, w: 800, h: 600 }];
    expect(staticSpots(3, bounds, all, AMBIENT_GHOST_SIZE_PX)).toHaveLength(0);
    let gs = initGhosts(3, 7, bounds, all);
    expect(gs.every((g) => !g.visible)).toBe(true);
    gs = stepGhosts(gs, AMBIENT_FRAME_MS, bounds, []);
    expect(gs.every((g) => g.visible)).toBe(true);
    expectValid(gs, { bounds, keepOut: [] });
  });

  it('drifts in open space at the ghost speed', () => {
    const bounds: Rect = { x: 0, y: 0, w: 1280, h: 720 };
    const g0 = initGhosts(1, 3, bounds, [])[0]!;
    let g = [g0];
    for (let i = 0; i < 10; i++) g = [...stepGhosts(g, 100, bounds, [])];
    expect(Math.hypot(g[0]!.x - g0.x, g[0]!.y - g0.y)).toBeGreaterThan(10);
  });

  it('caps the count at AMBIENT_GHOST_MAX', () => {
    expect(initGhosts(99, 1, { x: 0, y: 0, w: 1280, h: 720 }, [])).toHaveLength(AMBIENT_GHOST_MAX);
  });
});

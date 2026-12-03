import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKDROP_ALPHA, HERO_HEIGHT_FRACTION, MONSTER_CAP_ROAD_FRACTION, MONSTER_HEIGHT_FRACTION, PHOTO_BAND_BELOW_HORIZON, ROAD_BELOW_BOTTOM, SHADOW_ALPHA, TREASURE_HEIGHT_FRACTION } from '../draw/constants';
import { paintRun } from '../draw/render';
import type { RunAssets, RunView } from '../draw/render';
import { NO_EFFECT } from '../draw/effects';
import { fadeIn, monsterDrawHeight, monsterHeight } from '../draw/scene';
import { horizonY, laneX, projectY, stickerHeight } from '../draw/road';
import { READY_S, ROAD_DEPTH } from '../game/constants';
import { newRun } from '../game/step';
import type { Row, RunState } from '../game/types';
import { bmp, recorder } from './recorder';
import type { Call, FakeGradient } from './recorder';

const assets = (photo: ImageBitmap | null = bmp(800, 600)): RunAssets => ({ photo, hero: bmp(100, 200), monster: bmp(150, 100), treasure: bmp(60, 60) });
const palette = { bg: '#0d0b1e', line: 'LINE', flash: 'FLASH', arrow: 'ARROW', edge: 'EDGE', shadow: 'SHADOW', groundFar: 'GF', groundNear: 'GN', roadFar: 'RF', roadNear: 'RN', danger: 'DANGER', hudOutline: 'OUTLINE' };
const view = (over: Partial<RunView> = {}): RunView => ({ effect: NO_EFFECT, guide: 'none', visualLane: 0, timeS: 0, reducedMotion: false, phase: 'running', sparks: [], pops: [], hud: false, ...over });
const withRows = (rows: readonly Row[], lane: -1 | 0 | 1 = 0, over: Partial<RunState> = {}): RunState => ({ ...newRun(1, 'L1'), elapsed: READY_S, rows, lane, ...over });
const W = 640;
const H = 400;
const indexOf = (calls: Call[], pred: (c: Call) => boolean, from = 0): number => calls.findIndex((c, i) => i >= from && pred(c));

describe('paintRun layer order (T12, T13, Req 5)', () => {
  const rows: Row[] = [{ id: 0, z: 6, cells: ['monster', 'empty', 'treasure'] }];
  const paint = (): Call[] => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows(rows), assets(), palette, view());
    return calls;
  };

  it('paints background, photo, melt, ground, road, bands, lines, rows with shadows, hero, in that order', () => {
    const calls = paint();
    const bg = indexOf(calls, (c) => c.name === 'fillRect' && c.fill === palette.bg);
    const photo = indexOf(calls, (c) => c.name === 'drawImage');
    const gradients = calls.map((c, i) => (c.name === 'createLinearGradient' ? i : -1)).filter((i) => i >= 0);
    // Four gradients: melt, ground, road (then none for bands and lines).
    expect(gradients).toHaveLength(3);
    const [melt, ground, road] = gradients as [number, number, number];
    const bandFill = indexOf(calls, (c) => c.name === 'fill' && c.alpha < 0.1, road);
    const edgeStroke = indexOf(calls, (c) => c.name === 'stroke' && c.stroke === 'EDGE', road);
    const shadow = indexOf(calls, (c) => c.name === 'ellipse');
    const firstSticker = indexOf(calls, (c) => c.name === 'drawImage', photo + 1);
    expect(bg).toBe(1);
    expect(photo).toBeGreaterThan(bg);
    expect(melt).toBeGreaterThan(photo);
    expect(ground).toBeGreaterThan(melt);
    expect(road).toBeGreaterThan(ground);
    expect(bandFill).toBeGreaterThan(road);
    expect(edgeStroke).toBeGreaterThan(bandFill);
    expect(shadow).toBeGreaterThan(edgeStroke);
    expect(firstSticker).toBeGreaterThan(shadow);
    const images = calls.filter((c) => c.name === 'drawImage');
    expect(images).toHaveLength(4);
    expect((images[3]?.args[0] as ImageBitmap).height).toBe(200);
  });

  it('draws the photo once, at full opacity, clipped to the top band that ends 20% of the height below the horizon', () => {
    const calls = paint();
    const photos = calls.filter((c) => c.name === 'drawImage' && c.args.length === 9);
    expect(photos).toHaveLength(1);
    expect(photos[0]?.alpha).toBe(BACKDROP_ALPHA);
    expect(BACKDROP_ALPHA).toBe(1);
    const clip = calls.find((c) => c.name === 'clip');
    expect(clip).toBeDefined();
    const rect = calls.filter((c) => c.name === 'rect')[0] as Call;
    expect(rect.args[3]).toBeCloseTo(horizonY(H) + PHOTO_BAND_BELOW_HORIZON * H, 9);
    expect(calls.indexOf(clip as Call)).toBeLessThan(calls.indexOf(photos[0] as Call));
    // No photo draw after the melt.
    const meltAt = indexOf(calls, (c) => c.name === 'createLinearGradient');
    expect(calls.slice(meltAt).filter((c) => c.name === 'drawImage' && c.args.length === 9)).toHaveLength(0);
  });

  it('melts from the clear background to the solid background between horizon - 12% and horizon + 8%, then solid to the bottom', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([]), assets(), palette, view());
    const g = calls.find((c) => c.name === 'createLinearGradient') as Call;
    expect(g.args[1]).toBeCloseTo(horizonY(H) - 0.12 * H, 9);
    expect(g.args[3]).toBeCloseTo(horizonY(H) + 0.08 * H, 9);
    const at = calls.indexOf(g);
    const gradient = calls.slice(at).find((c) => c.name === 'fillRect')?.fill as FakeGradient;
    expect(gradient.stops[0]?.[1]).toMatch(/\/ 0\)$/);
    expect(gradient.stops[1]).toEqual([1, palette.bg]);
    const solid = calls.slice(at).find((c) => c.name === 'fillRect' && c.fill === palette.bg) as Call;
    expect(solid.args[1]).toBeCloseTo(horizonY(H) + 0.08 * H, 9);
    expect((solid.args[1] as number) + (solid.args[3] as number)).toBeCloseTo(H, 9);
  });

  it('fills the road as one opaque shape that reaches below the bottom edge', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([]), assets(null), palette, view());
    const roadGradient = calls.filter((c) => c.name === 'createLinearGradient')[2] as Call;
    expect(roadGradient.args[3]).toBeCloseTo(ROAD_BELOW_BOTTOM * H, 9);
    const at = calls.indexOf(roadGradient);
    const fill = calls.slice(at).find((c) => c.name === 'fill') as Call;
    expect(fill.alpha).toBe(1);
    const lowest = Math.max(...calls.slice(at, calls.indexOf(fill)).filter((c) => c.name === 'lineTo').map((c) => c.args[1] as number));
    expect(lowest).toBeGreaterThan(H);
  });

  it('puts a shadow ellipse of alpha 0.45 under every sticker, before its picture', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: 0.5, cells: ['monster', 'empty', 'treasure'] }]), assets(null), palette, view());
    const ellipses = calls.filter((c) => c.name === 'ellipse');
    expect(ellipses).toHaveLength(3);
    for (const e of ellipses) expect(e.alpha).toBeCloseTo(SHADOW_ALPHA * fadeIn(0.5), 9);
    ellipses.forEach((e, i) => {
      const nextImage = calls.findIndex((c, k) => k > calls.indexOf(e) && c.name === 'drawImage');
      expect(nextImage).toBeGreaterThan(calls.indexOf(e));
      expect(calls.filter((c) => c.name === 'drawImage').indexOf(calls[nextImage] as Call)).toBe(i);
    });
  });

  it('uses the sticker sizes 0.42, 0.38 and 0.20 of the stage height at the player line (T14)', () => {
    expect([MONSTER_HEIGHT_FRACTION, HERO_HEIGHT_FRACTION, TREASURE_HEIGHT_FRACTION]).toEqual([0.42, 0.38, 0.2]);
    const a = assets(null);
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: 0, cells: ['monster', 'empty', 'treasure'] }]), a, palette, view({ reducedMotion: true }));
    const high = (img: ImageBitmap): number => (calls.find((c) => c.name === 'drawImage' && c.args[0] === img) as Call).args[4] as number;
    // At the player line the monster is capped at the hero's height (see the next test); its share is 0.42 of the stage before the cap.
    expect(stickerHeight(0, H, MONSTER_HEIGHT_FRACTION)).toBeCloseTo(0.42 * H, 9);
    // The wide 150x100 monster is also scaled to fit the hero's drawn width (100x200 hero: half its height).
    expect(high(a.monster)).toBeCloseTo(0.38 * H * 0.5 * (100 / 150), 9);
    expect(high(a.hero)).toBeCloseTo(0.38 * H, 9);
    expect(high(a.treasure)).toBeCloseTo(0.2 * H, 9);
  });

  it('as painted, a monster in the last 15% of the road is never drawn taller than the hero (200 runs)', () => {
    fc.assert(
      fc.property(fc.double({ min: -0.9, max: MONSTER_CAP_ROAD_FRACTION * ROAD_DEPTH, noNaN: true }), fc.constantFrom<0 | 1 | 2>(0, 1, 2), (z, lane) => {
        const a = assets(null);
        const { surface, calls } = recorder();
        const cells: Row['cells'] = lane === 0 ? ['monster', 'empty', 'empty'] : lane === 1 ? ['empty', 'monster', 'empty'] : ['empty', 'empty', 'monster'];
        paintRun(surface, W, H, withRows([{ id: 0, z, cells }], 0), a, palette, view({ reducedMotion: true }));
        const high = (img: ImageBitmap): number => (calls.find((c) => c.name === 'drawImage' && c.args[0] === img) as Call).args[4] as number;
        expect(high(a.monster)).toBeLessThanOrEqual(high(a.hero) + 1e-9);
      }),
      { numRuns: 200 },
    );
  });

  it('never draws a monster taller than the hero within the last 15% of the road, so the hero is always seen (Felina\'s review)', () => {
    const hero = stickerHeight(0, H, HERO_HEIGHT_FRACTION);
    fc.assert(
      fc.property(fc.double({ min: -3, max: ROAD_DEPTH, noNaN: true }), (z) => {
        const m = monsterHeight(z, H);
        if (z <= MONSTER_CAP_ROAD_FRACTION * ROAD_DEPTH) expect(m).toBeLessThanOrEqual(hero + 1e-9);
        else expect(m).toBeCloseTo(stickerHeight(z, H, MONSTER_HEIGHT_FRACTION), 9);
      }),
    );
    // And as drawn: a monster in the grace window behind the hero (z below 0) is the hero's height at most.
    const a = assets(null);
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: -0.8, cells: ['empty', 'monster', 'empty'] }]), a, palette, view({ reducedMotion: true }));
    expect((calls.find((c) => c.name === 'drawImage' && c.args[0] === a.monster) as Call).args[4] as number).toBeLessThanOrEqual(hero + 1e-9);
    // The hero is drawn after (on top of) the monster.
    const order = calls.filter((c) => c.name === 'drawImage').map((c) => c.args[0]);
    expect(order.indexOf(a.hero)).toBeGreaterThan(order.indexOf(a.monster));
  });

  it('as painted, a monster in the last 15% of the road fits inside the hero in width and height and keeps its aspect ratio (200 runs)', () => {
    const size = fc.integer({ min: 20, max: 400 });
    fc.assert(
      fc.property(size, size, size, size, fc.double({ min: -0.9, max: MONSTER_CAP_ROAD_FRACTION * ROAD_DEPTH, noNaN: true }), fc.constantFrom<0 | 1 | 2>(0, 1, 2), (mw, mh, hw, hh, z, lane) => {
        const a: RunAssets = { photo: null, hero: bmp(hw, hh), monster: bmp(mw, mh), treasure: bmp(60, 60) };
        const { surface, calls } = recorder();
        const cells: Row['cells'] = [lane === 0 ? 'monster' : 'empty', lane === 1 ? 'monster' : 'empty', lane === 2 ? 'monster' : 'empty'];
        paintRun(surface, W, H, withRows([{ id: 0, z, cells }], 0), a, palette, view({ reducedMotion: true }));
        const size4 = (img: ImageBitmap): { w: number; h: number } => {
          const c = calls.find((k) => k.name === 'drawImage' && k.args[0] === img) as Call;
          return { w: c.args[3] as number, h: c.args[4] as number };
        };
        const m = size4(a.monster);
        const hero = size4(a.hero);
        expect(m.w).toBeLessThanOrEqual(hero.w + 1e-6);
        expect(m.h).toBeLessThanOrEqual(hero.h + 1e-6);
        expect(m.w / m.h).toBeCloseTo(mw / mh, 6);
      }),
      { numRuns: 200 },
    );
    // The wide 150x100 monster against the 100x200 hero, pure.
    const heroW = stickerHeight(0, H, HERO_HEIGHT_FRACTION) * 0.5;
    expect(monsterDrawHeight(1, H, { width: 150, height: 100 }, { width: 100, height: 200 }) * 1.5).toBeLessThanOrEqual(heroW + 1e-9);
  });

  it('fades the ground in from the horizon, so the photo meets the ground with no hard line', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([]), assets(), { ...palette, groundFar: '#101a3a' }, view());
    const ground = calls.filter((c) => c.name === 'createLinearGradient')[1] as Call;
    expect(ground.args[1]).toBeCloseTo(horizonY(H), 9);
    const g = calls.slice(calls.indexOf(ground)).find((c) => c.name === 'fillRect')?.fill as FakeGradient;
    expect(g.stops[0]?.[0]).toBe(0);
    expect(g.stops[0]?.[1]).toBe('rgb(16 26 58 / 0)');
    expect(g.stops[1]?.[1]).toBe('#101a3a');
    // The melt is solid at horizon + 8%, where the ground is solid too.
    expect((g.stops[1]?.[0] as number) * (H - horizonY(H))).toBeCloseTo(0.08 * H, 6);
  });

  it('draws the lane dividers in white at alpha 0.55, thicker near the player', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([]), assets(null), palette, view({ reducedMotion: true }));
    const dashes = calls.filter((c) => c.name === 'stroke' && c.stroke === 'LINE');
    expect(dashes.length).toBeGreaterThan(8);
    for (const d of dashes) expect(d.alpha).toBe(0.55);
    const widths = dashes.map((d) => d.width);
    expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths) * 2);
  });

  it('keeps each sticker\'s shape, stands it on the road at its lane and depth, and draws rows far to near', () => {
    const a = assets(null);
    const { surface, calls } = recorder();
    const rs: Row[] = [
      { id: 0, z: 3, cells: ['empty', 'monster', 'empty'] },
      { id: 1, z: 9, cells: ['empty', 'monster', 'empty'] },
    ];
    paintRun(surface, W, H, withRows(rs), a, palette, view({ reducedMotion: true }));
    const monsters = calls.filter((c) => c.name === 'drawImage' && c.args[0] === a.monster);
    expect(monsters).toHaveLength(2);
    const [far, near] = monsters.map((c) => c.args as [ImageBitmap, number, number, number, number]) as [[ImageBitmap, number, number, number, number], [ImageBitmap, number, number, number, number]];
    expect(far[4]).toBeLessThan(near[4]);
    expect(near[3] / near[4]).toBeCloseTo(1.5, 9);
    expect(near[4]).toBeCloseTo(stickerHeight(3, H, MONSTER_HEIGHT_FRACTION), 9);
    expect(near[1] + near[3] / 2).toBeCloseTo(laneX(0, 3, W), 9);
    expect(near[2] + near[4]).toBeCloseTo(projectY(3, H), 9);
  });

  it('fades stickers in over the first tenth of the road (T15)', () => {
    expect(fadeIn(ROAD_DEPTH)).toBe(0);
    expect(fadeIn(ROAD_DEPTH * 0.9)).toBeCloseTo(1, 9);
    expect(fadeIn(0)).toBe(1);
    fc.assert(
      fc.property(fc.double({ min: 0, max: ROAD_DEPTH, noNaN: true }), fc.double({ min: 0, max: ROAD_DEPTH, noNaN: true }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(fadeIn(lo)).toBeGreaterThanOrEqual(fadeIn(hi));
        expect(fadeIn(lo)).toBeLessThanOrEqual(1);
        expect(fadeIn(hi)).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('shows the hero in the eased lane, and dims it while it cannot lose a life', () => {
    const a = assets(null);
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([], 1), a, palette, view({ visualLane: 0.5, reducedMotion: true }));
    const hero = calls.find((c) => c.name === 'drawImage' && c.args[0] === a.hero) as Call;
    const [, x, , sw] = hero.args as [ImageBitmap, number, number, number];
    expect(x + sw / 2).toBeCloseTo(laneX(0.5, 0, W), 9);
    const dim = recorder();
    paintRun(dim.surface, W, H, withRows([], 0, { invulnerableFor: 0.3 }), a, palette, view({ reducedMotion: true }));
    expect((dim.calls.find((c) => c.name === 'drawImage' && c.args[0] === a.hero) as Call).alpha).toBeLessThan(1);
  });

  it('works without a photo and leaves the drawing state paired (save and restore)', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: 5, cells: ['treasure', 'monster', 'empty'] }]), assets(null), palette, view({ guide: 'glowing' }));
    expect(calls.filter((c) => c.name === 'drawImage' && c.args.length === 9)).toHaveLength(0);
    expect(calls.filter((c) => c.name === 'save')).toHaveLength(calls.filter((c) => c.name === 'restore').length);
  });
});

describe('paintRun is pure (T11, Req 4.1, 4.3)', () => {
  it('gives identical drawing calls for equal inputs', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 500, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), fc.boolean(), (distance, visualLane, timeS, reducedMotion) => {
        const state = withRows([{ id: 2, z: 7, cells: ['monster', 'treasure', 'empty'] }], 0, { distance });
        const one = recorder();
        const two = recorder();
        paintRun(one.surface, W, H, state, assets(), palette, view({ visualLane, timeS, reducedMotion }));
        paintRun(two.surface, W, H, state, assets(), palette, view({ visualLane, timeS, reducedMotion }));
        expect(JSON.stringify(one.calls)).toBe(JSON.stringify(two.calls));
      }),
    );
  });

  it('reads no clock, random number, page or window in the painting files', () => {
    for (const f of ['render.ts', 'scene.ts', 'bands.ts', 'color.ts', 'arrow.ts', 'road.ts']) {
      const code = readFileSync(join(process.cwd(), 'apps/run/draw', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/\bDate\b|performance\.|Math\.random|\bdocument\b|\bwindow\b/);
    }
  });
});

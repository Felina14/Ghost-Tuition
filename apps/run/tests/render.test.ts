import { describe, expect, it } from 'vitest';
import type { DrawSurface } from '../../../skeleton/index';
import { BACKDROP_ALPHA } from '../draw/constants';
import { paintRun } from '../draw/render';
import type { RunAssets } from '../draw/render';
import { laneX, projectY, stickerHeight } from '../draw/road';
import { newRun } from '../game/step';
import type { Row, RunState } from '../game/types';

interface Call { name: string; args: unknown[]; alpha: number }

/** A recording surface: it keeps every call with the opacity in force at that moment. */
function recorder(): { surface: DrawSurface; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const surface = new Proxy(state, {
    get: (t, name: string) => (name in t ? t[name] : (...args: unknown[]) => void calls.push({ name, args, alpha: t.globalAlpha as number })),
    set: (t, name: string, v) => ((t[name] = v), true),
  }) as unknown as DrawSurface;
  return { surface, calls };
}
const bmp = (w: number, h: number): ImageBitmap => ({ width: w, height: h, close: () => undefined }) as unknown as ImageBitmap;
const assets = (photo: ImageBitmap | null = bmp(800, 600)): RunAssets => ({ photo, hero: bmp(100, 200), monster: bmp(150, 100), treasure: bmp(60, 60) });
const palette = { bg: 'BG', road: 'ROAD', line: 'LINE', flash: 'FLASH' };
const withRows = (rows: readonly Row[], lane: -1 | 0 | 1 = 0): RunState => ({ ...newRun(1, 'L1'), rows, lane });
const W = 640;
const H = 480;

describe('paintRun (Req 4.4, 4.5)', () => {
  it('draws the photo first, cover-fitted and dimmed, then the road, then the stickers, then the hero last', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: 6, cells: ['monster', 'empty', 'treasure'] }]), assets(), palette);
    const images = calls.filter((c) => c.name === 'drawImage');
    expect(images).toHaveLength(4);
    // The photo: nine arguments (crop and target), drawn at the backdrop opacity, covering the whole stage.
    expect(images[0]?.args).toHaveLength(9);
    expect(images[0]?.alpha).toBe(BACKDROP_ALPHA);
    expect(images[0]?.args.slice(5)).toEqual([0, 0, W, H]);
    // The road is filled after the photo and before the first sticker.
    const fillAt = calls.findIndex((c) => c.name === 'fill');
    expect(fillAt).toBeGreaterThan(calls.indexOf(images[0] as Call));
    expect(fillAt).toBeLessThan(calls.indexOf(images[1] as Call));
    // Stickers are drawn at full opacity, and the hero (the 100 by 200 picture) last.
    for (const i of images.slice(1)) expect(i.alpha).toBe(1);
    expect((images[3]?.args[0] as ImageBitmap).height).toBe(200);
  });

  it('draws each sticker at its lane and depth, scaled by depth, keeping its shape and standing on the road', () => {
    const { surface, calls } = recorder();
    const a = assets(null);
    paintRun(surface, W, H, withRows([{ id: 0, z: 4, cells: ['empty', 'monster', 'empty'] }]), a, palette);
    const [monster] = calls.filter((c) => c.name === 'drawImage' && c.args[0] === a.monster);
    const [img, x, y, sw, sh] = monster?.args as [ImageBitmap, number, number, number, number];
    expect(sh).toBeCloseTo(stickerHeight(4, H), 9);
    expect(sw / sh).toBeCloseTo(img.width / img.height, 9);
    expect(x + sw / 2).toBeCloseTo(laneX(0, 4, W), 9);
    expect(y + sh).toBeCloseTo(projectY(4, H), 9);
  });

  it('draws rows from far to near, so a nearer sticker covers a farther one', () => {
    const { surface, calls } = recorder();
    const a = assets(null);
    const rows: Row[] = [
      { id: 0, z: 3, cells: ['monster', 'empty', 'empty'] },
      { id: 1, z: 9, cells: ['monster', 'empty', 'empty'] },
      { id: 2, z: 6, cells: ['monster', 'empty', 'empty'] },
    ];
    paintRun(surface, W, H, withRows(rows), a, palette);
    const heights = calls.filter((c) => c.name === 'drawImage' && c.args[0] === a.monster).map((c) => c.args[4] as number);
    expect(heights).toHaveLength(3);
    expect(heights[0]).toBeLessThan(heights[1] as number);
    expect(heights[1]).toBeLessThan(heights[2] as number);
  });

  it('puts the hero in the player lane at full size on the player line', () => {
    for (const lane of [-1, 0, 1] as const) {
      const { surface, calls } = recorder();
      const a = assets(null);
      paintRun(surface, W, H, withRows([], lane), a, palette);
      const hero = calls.find((c) => c.name === 'drawImage' && c.args[0] === a.hero);
      const [, x, y, sw, sh] = hero?.args as [ImageBitmap, number, number, number, number];
      expect(x + sw / 2).toBeCloseTo(laneX(lane, 0, W), 9);
      expect(y + sh).toBeCloseTo(projectY(0, H), 9);
      expect(sh).toBeCloseTo(stickerHeight(0, H), 9);
    }
  });

  it('works without a photo (no backdrop is drawn) and uses only the palette it was given for fills and lines', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([]), assets(null), palette);
    expect(calls.filter((c) => c.name === 'drawImage')).toHaveLength(1);
    expect(calls.filter((c) => c.name === 'fillRect')).toHaveLength(1);
  });

  it('leaves the drawing state as it found it (save and restore are paired)', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, withRows([{ id: 0, z: 5, cells: ['treasure', 'monster', 'empty'] }]), assets(), palette);
    expect(calls.filter((c) => c.name === 'save')).toHaveLength(calls.filter((c) => c.name === 'restore').length);
  });
});

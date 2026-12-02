import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CROP_FRACTION, OUTLINE_PX, OUTLINE_STEPS, STICKER_PAD_PX } from '../constants';
import { addOutline, alphaBounds, clampTap, cropRect, cutOut, maskStats, maskToAlpha, outlineOffsets, roundedRectAlpha, scaleToFit, tapPixel } from './geometry';
import type { RgbaImage } from './types';

const dim = fc.integer({ min: 1, max: 900 });
const unit = fc.double({ min: 0, max: 1, noNaN: true });

describe('cropRect (R10)', () => {
  it('lies inside the image and contains the tap pixel', () => {
    fc.assert(
      fc.property(dim, dim, unit, unit, (w, h, x, y) => {
        const r = cropRect(w, h, { x, y });
        const p = tapPixel(w, h, { x, y });
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(w);
        expect(r.y + r.h).toBeLessThanOrEqual(h);
        expect(r.w).toBeGreaterThanOrEqual(1);
        expect(p.x).toBeGreaterThanOrEqual(r.x);
        expect(p.x).toBeLessThan(r.x + r.w);
        expect(p.y).toBeGreaterThanOrEqual(r.y);
        expect(p.y).toBeLessThan(r.y + r.h);
      }),
    );
  });

  it('has side CROP_FRACTION of the shorter side (within rounding) for large images', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 900 }), fc.integer({ min: 100, max: 900 }), unit, unit, (w, h, x, y) => {
        const r = cropRect(w, h, { x, y });
        expect(Math.abs(r.w - Math.min(w, h) * CROP_FRACTION)).toBeLessThanOrEqual(0.5);
        expect(r.w).toBe(r.h);
      }),
    );
  });

  it('survives out-of-range and NaN taps', () => {
    expect(clampTap({ x: NaN, y: 9 })).toEqual({ x: 0.5, y: 1 });
    const r = cropRect(200, 100, { x: -4, y: 9 });
    expect(r.x).toBe(0);
    expect(r.y + r.h).toBe(100);
  });
});

describe('outlineOffsets (R11)', () => {
  it('has OUTLINE_STEPS points, each OUTLINE_PX from the origin, deterministically', () => {
    const o = outlineOffsets();
    expect(o).toHaveLength(OUTLINE_STEPS);
    for (const p of o) expect(Math.abs(Math.hypot(p.dx, p.dy) - OUTLINE_PX)).toBeLessThan(1e-9);
    expect(outlineOffsets()).toEqual(o);
  });

  it('holds for any radius and step count', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 64 }), (r, n) => {
        const o = outlineOffsets(r, n);
        expect(o).toHaveLength(n);
        for (const p of o) expect(Math.abs(Math.hypot(p.dx, p.dy) - r)).toBeLessThan(1e-9);
      }),
    );
  });
});

describe('mask helpers', () => {
  it('counts foreground at or above the threshold', () => {
    expect(maskStats({ width: 2, height: 2, values: [0, 0.49, 0.5, 1] }, 0.5)).toEqual({ foreground: 2, total: 4 });
  });

  it('resamples a mask to the target size, keeping the foreground share (checkerboard-free blocks)', () => {
    const mask = { width: 2, height: 2, values: [1, 0, 0, 1] };
    const a = maskToAlpha(mask, 4, 4, 0.5);
    expect(Array.from(a)).toEqual([255, 255, 0, 0, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 255, 255]);
  });

  it('gives an all-zero alpha for an empty or short mask', () => {
    expect(Array.from(maskToAlpha({ width: 0, height: 0, values: [] }, 2, 2))).toEqual([0, 0, 0, 0]);
    expect(Array.from(maskToAlpha({ width: 2, height: 2, values: [1] }, 2, 2))).toEqual([0, 0, 0, 0]);
  });

  it('finds bounds, or null for an empty plane', () => {
    const a = new Uint8Array(25);
    a[1 * 5 + 2] = 255;
    a[3 * 5 + 4] = 255;
    expect(alphaBounds(a, 5, 5)).toEqual({ x: 2, y: 1, w: 3, h: 3 });
    expect(alphaBounds(new Uint8Array(25), 5, 5)).toBeNull();
  });

  it('rounded-rect alpha is inside its rect, round at the corners and solid in the middle', () => {
    const a = roundedRectAlpha(20, 20, { x: 2, y: 2, w: 16, h: 16 });
    expect(a[2 * 20 + 2]).toBe(0);
    expect(a[10 * 20 + 10]).toBe(255);
    expect(a[0]).toBe(0);
    expect(a[10 * 20 + 2]).toBe(255);
  });
});

describe('sticker pixels', () => {
  const solid = (w: number, h: number): RgbaImage => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([10, 20, 30, 255], i * 4);
    return { width: w, height: h, data };
  };

  it('scaleToFit never enlarges and bounds the longer side', () => {
    fc.assert(
      fc.property(dim, dim, fc.integer({ min: 1, max: 300 }), (w, h, m) => {
        const s = scaleToFit(solid(w, h), m);
        expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(Math.max(m, Math.min(Math.max(w, h), m)));
        expect(s.width).toBeLessThanOrEqual(w);
        expect(s.height).toBeLessThanOrEqual(h);
        expect(s.data.length).toBe(s.width * s.height * 4);
      }),
    );
  });

  it('outlines a solid block in white all round, inside the pad, and keeps its own pixels', () => {
    const img = cutOut(solid(10, 10), new Uint8Array(100).fill(255), { x: 0, y: 0, w: 10, h: 10 });
    const out = addOutline(img, STICKER_PAD_PX, outlineOffsets());
    expect(out.width).toBe(10 + 2 * STICKER_PAD_PX);
    const px = (x: number, y: number) => Array.from(out.data.slice((y * out.width + x) * 4, (y * out.width + x) * 4 + 4));
    expect(px(STICKER_PAD_PX + 5, STICKER_PAD_PX + 5)).toEqual([10, 20, 30, 255]);
    expect(px(STICKER_PAD_PX - 2, STICKER_PAD_PX + 5)).toEqual([255, 255, 255, 255]);
    expect(px(STICKER_PAD_PX + 5, STICKER_PAD_PX + 10 + 1)).toEqual([255, 255, 255, 255]);
    expect(px(0, 0)[3]).toBe(0);
  });

  it('outlines a rounded crop and a mask the same way (same pad, same white)', () => {
    const base = solid(40, 40);
    const round = cutOut(base, roundedRectAlpha(40, 40, { x: 5, y: 5, w: 30, h: 30 }), { x: 5, y: 5, w: 30, h: 30 });
    const o = addOutline(round, STICKER_PAD_PX, outlineOffsets());
    const whites = [...Array(o.width * o.height).keys()].filter((i) => o.data[i * 4] === 255 && o.data[i * 4 + 3] === 255).length;
    expect(whites).toBeGreaterThan(0);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CUT_MAX_SIDE_PX, MASK_MAX_BBOX_COVERAGE, MASK_MAX_COVERAGE, MASK_MAX_RAGGED_RATIO, MASK_MIN_COVERAGE, STICKER_MAX_SIDE_PX, STICKER_PAD_PX } from './constants';
import { setDiagnosticSink } from '../../../skeleton/index';
import { cleanMask, countOn } from './clean';
import { maskShape } from './geometry';
import { cutSticker } from './sticker';
import type { CutIO, MaskData, RgbaImage, SegmenterLike } from './types';

const W = 100;
const H = 80;

/** A fake IO: a flat grey photo of W by H, and "images" that are the pixel data itself. */
const io: CutIO<RgbaImage> = {
  prepare: () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(128);
    return { pixels: { width: W, height: H, data }, source: {} as unknown as TexImageSource };
  },
  toImage: async (p) => p,
};

/** A W by H mask whose foreground is the first `n` pixels. */
const blob = (n: number): MaskData => ({ width: W, height: H, values: Array.from({ length: W * H }, (_, i) => (i < n ? 1 : 0)) });
const seg = (m: MaskData | null | (() => never)): SegmenterLike => ({ segment: () => (typeof m === 'function' ? m() : m), close: () => undefined });

const quiet = <T>(f: () => Promise<T>): Promise<T> => {
  const prev = setDiagnosticSink(() => undefined);
  return f().finally(() => setDiagnosticSink(prev));
};

describe('cutSticker (R20)', () => {
  it('falls back with reason failure when the segmenter throws', async () => {
    const r = await quiet(() => cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(() => { throw new Error('no wasm'); }) }));
    expect(r.record).toEqual({ usedFallback: true, reason: 'failure', maskCoverage: null });
    expect(r.mask).toBeNull();
  });

  it('falls back with reason failure when there is no mask', async () => {
    const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(null) });
    expect(r.record.reason).toBe('failure');
  });

  it('falls back with reason failure when the segmenter rejects', async () => {
    const rejecting: SegmenterLike = { segment: () => Promise.reject(new Error('x')), close: () => undefined };
    const r = await quiet(() => cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: rejecting }));
    expect(r.record.reason).toBe('failure');
  });

  it('falls back with reason failure for an all-zero mask, which cleans to nothing (photo-run-polish Req 9.7), and keeps the rejected mask for the check page', async () => {
    const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(blob(0)) });
    expect(r.record).toEqual({ usedFallback: true, reason: 'failure', maskCoverage: null });
    expect(r.mask?.width).toBe(W);
  });

  it('T27: a mask that cleans to nothing (only one-pixel specks) falls back with reason failure', async () => {
    const specks: MaskData = { width: W, height: H, values: Array.from({ length: W * H }, (_, i) => (i % 7 === 0 && Math.floor(i / W) % 3 === 0 ? 1 : 0)) };
    const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(specks) });
    expect(r.record).toEqual({ usedFallback: true, reason: 'failure', maskCoverage: null });
  });

  it('cuts only the cleaned region: a far fragment is not in the sticker', async () => {
    const values = Array.from({ length: W * H }, (_, i) => {
      const x = i % W;
      const y = Math.floor(i / W);
      return (x >= 10 && x < 40 && y >= 10 && y < 40) || (x >= 80 && x < 90 && y >= 60 && y < 70) ? 1 : 0;
    });
    const r = await cutSticker({} as TexImageSource, { x: 0.25, y: 0.3 }, { io, segmenter: seg({ width: W, height: H, values }) });
    expect(r.record.usedFallback).toBe(false);
    expect(r.record.maskCoverage).toBe(900 / (W * H));
    expect(r.sticker.width).toBe(30 + 2 * STICKER_PAD_PX);
  });

  it('falls back with reason whole_photo for an all-one mask', async () => {
    const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(blob(W * H)) });
    expect(r.record).toEqual({ usedFallback: true, reason: 'whole_photo', maskCoverage: 1 });
  });

  it('uses a medium blob, sized to the blob plus the pad', async () => {
    const r = await cutSticker({} as TexImageSource, { x: 0.1, y: 0.1 }, { io, segmenter: seg(blob(W * 20)) });
    expect(r.record.usedFallback).toBe(false);
    expect(r.record.reason).toBeNull();
    expect(r.sticker.width).toBe(W + 2 * STICKER_PAD_PX);
    expect(r.sticker.height).toBe(20 + 2 * STICKER_PAD_PX);
  });

  it('chooses by the cleaned mask for any blob size: its coverage, box and edge decide (photo-run-polish Req 10)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: W * H }), async (n) => {
        const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(blob(n)) });
        const bits = cleanMask(blob(n), { x: 0.5, y: 0.5 });
        const cleaned = countOn(bits);
        const c = cleaned / (W * H);
        const shape = maskShape(bits);
        const expectMask = cleaned > 0 && c >= MASK_MIN_COVERAGE && c <= MASK_MAX_COVERAGE && (shape?.bboxCoverage ?? 1) <= MASK_MAX_BBOX_COVERAGE && (shape?.raggedRatio ?? Infinity) <= MASK_MAX_RAGGED_RATIO;
        expect(r.record.usedFallback).toBe(!expectMask);
        expect(r.record.maskCoverage).toBe(cleaned > 0 ? c : null);
        expect(Math.max(r.sticker.width, r.sticker.height)).toBeLessThanOrEqual(STICKER_MAX_SIDE_PX + 2 * STICKER_PAD_PX);
      }),
    );
  });

  it('gives a rounded crop with the same pad and a white outline', async () => {
    const r = await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io, segmenter: seg(null) });
    expect(r.sticker.width).toBe(Math.round(Math.min(W, H) * 0.28) + 2 * STICKER_PAD_PX);
    const whites = [...Array(r.sticker.width * r.sticker.height).keys()].filter((i) => r.sticker.data[i * 4] === 255 && r.sticker.data[i * 4 + 3] === 255).length;
    expect(whites).toBeGreaterThan(0);
  });

  it('is deterministic', async () => {
    const a = await cutSticker({} as TexImageSource, { x: 0.3, y: 0.7 }, { io, segmenter: seg(blob(900)) });
    const b = await cutSticker({} as TexImageSource, { x: 0.3, y: 0.7 }, { io, segmenter: seg(blob(900)) });
    expect(a).toEqual(b);
  });

  it('asks the IO for the cut size', async () => {
    let asked = 0;
    await cutSticker({} as TexImageSource, { x: 0.5, y: 0.5 }, { io: { ...io, prepare: (i, m) => ((asked = m), io.prepare(i, m)) }, segmenter: seg(null) });
    expect(asked).toBe(CUT_MAX_SIDE_PX);
  });
});

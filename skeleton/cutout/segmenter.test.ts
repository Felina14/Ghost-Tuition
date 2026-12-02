import { describe, expect, it } from 'vitest';
import type { InteractiveSegmenterLike, MaskLike } from '../tracker/landmarkers';
import { wrapSegmenter } from './segmenter';

const maskOf = (over: Partial<MaskLike> & { f?: Float32Array; u?: Uint8Array }): { mask: MaskLike; closed: () => boolean } => {
  let closed = false;
  const mask: MaskLike = {
    width: 2,
    height: 1,
    hasFloat32Array: () => over.f !== undefined,
    getAsFloat32Array: () => over.f as Float32Array,
    hasUint8Array: () => over.u !== undefined,
    getAsUint8Array: () => over.u as Uint8Array,
    close: () => void (closed = true),
  };
  return { mask, closed: () => closed };
};
const innerOf = (masks: readonly MaskLike[] | undefined, seen: { roi?: unknown } = {}): InteractiveSegmenterLike => ({
  segment: (_i, roi, cb) => {
    seen.roi = roi;
    cb(masks ? { confidenceMasks: masks } : {});
  },
  close: () => undefined,
});
const src = {} as TexImageSource;

describe('wrapSegmenter', () => {
  it('copies a float mask inside the callback, closes it, and sends the tap as a keypoint', async () => {
    const f = new Float32Array([0.2, 0.9]);
    const { mask, closed } = maskOf({ f });
    const seen: { roi?: unknown } = {};
    const out = await wrapSegmenter(innerOf([mask], seen)).segment(src, { x: 0.25, y: 0.75 });
    f[0] = 5;
    expect(Array.from(out?.values ?? [])).toEqual([expect.closeTo(0.2, 5), expect.closeTo(0.9, 5)]);
    expect(closed()).toBe(true);
    expect(seen.roi).toEqual({ keypoint: { x: 0.25, y: 0.75 } });
  });

  it('scales a uint8 mask in 0..255 to 0..1 and keeps 0/1 category values', async () => {
    const a = await wrapSegmenter(innerOf([maskOf({ u: new Uint8Array([0, 255]) }).mask])).segment(src, { x: 0, y: 0 });
    expect(Array.from(a?.values ?? [])).toEqual([0, 1]);
    const b = await wrapSegmenter(innerOf([maskOf({ u: new Uint8Array([0, 1]) }).mask])).segment(src, { x: 0, y: 0 });
    expect(Array.from(b?.values ?? [])).toEqual([0, 1]);
  });

  it('returns null when there is no mask', () => {
    expect(wrapSegmenter(innerOf(undefined)).segment(src, { x: 0, y: 0 })).toBeNull();
    expect(wrapSegmenter(innerOf([])).segment(src, { x: 0, y: 0 })).toBeNull();
  });
});

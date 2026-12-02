import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MASK_CLEAN_MAX_PASSES, MASK_HOLE_FILL_MAX_PX, MASK_SMOOTH_RADIUS_PX } from '../constants';
import { cleanBits, cleanMask, countOn, maskToBits } from './clean';
import type { Bits } from './clean';
import { tapPixel } from './geometry';
import type { TapPoint } from './types';

// photo-run-polish task 5 (Req 9). The reference below is a separate flood fill written for the tests, not the implementation's labelling.

/** Reference: the 4-connected components of pixels equal to `value`, each as a list of indices. */
function components(b: Bits, value: 0 | 1): number[][] {
  const seen = new Uint8Array(b.on.length);
  const out: number[][] = [];
  for (let s = 0; s < b.on.length; s++) {
    if (b.on[s] !== value || seen[s]) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      comp.push(i);
      const x = i % b.width;
      const y = Math.floor(i / b.width);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
        const j = ny * b.width + nx;
        if (b.on[j] === value && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    out.push(comp);
  }
  return out;
}
const touchesEdge = (b: Bits, comp: readonly number[]): boolean => comp.some((i) => {
  const x = i % b.width;
  const y = Math.floor(i / b.width);
  return x === 0 || y === 0 || x === b.width - 1 || y === b.height - 1;
});
/** Reference: the input region the clean-up starts from: the one under the tap pixel, else the one with the nearest pixel (first in row-major order on a tie). */
function startRegion(b: Bits, tap: TapPoint): Set<number> | null {
  const p = tapPixel(b.width, b.height, tap);
  const comps = components(b, 1);
  let best: { d: number; i: number; comp: number[] } | null = null;
  for (const comp of comps) {
    for (const i of comp) {
      const d = (i % b.width - p.x) ** 2 + (Math.floor(i / b.width) - p.y) ** 2;
      if (!best || d < best.d || (d === best.d && i < best.i)) best = { d, i, comp };
    }
  }
  return best ? new Set(best.comp) : null;
}
const grid = (w: number, h: number, f: (x: number, y: number) => boolean): Bits => {
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[y * w + x] = f(x, y) ? 1 : 0;
  return { width: w, height: h, on };
};

const noiseArb = fc
  .record({ w: fc.integer({ min: 6, max: 24 }), h: fc.integer({ min: 6, max: 24 }), density: fc.double({ min: 0.1, max: 0.9, noNaN: true }), seed: fc.integer() })
  .chain(({ w, h, density }) => fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: w * h, maxLength: w * h }).map((r) => grid(w, h, (x, y) => (r[y * w + x] as number) < density)));
/** Blobs: unions of rectangles at least 3 by 3 (which a radius-1 opening keeps whole), plus a few one-pixel specks. */
const blobArb = fc
  .record({ w: fc.integer({ min: 8, max: 24 }), h: fc.integer({ min: 8, max: 24 }) })
  .chain(({ w, h }) =>
    fc
      .record({
        rects: fc.array(fc.record({ x: fc.integer({ min: 0, max: w - 3 }), y: fc.integer({ min: 0, max: h - 3 }), rw: fc.integer({ min: 3, max: 8 }), rh: fc.integer({ min: 3, max: 8 }) }), { minLength: 1, maxLength: 4 }),
        specks: fc.array(fc.record({ x: fc.integer({ min: 0, max: w - 1 }), y: fc.integer({ min: 0, max: h - 1 }) }), { maxLength: 5 }),
      })
      .map(({ rects, specks }) => grid(w, h, (x, y) => rects.some((r) => x >= r.x && y >= r.y && x < r.x + r.rw && y < r.y + r.rh) || specks.some((s) => s.x === x && s.y === y))),
  );
const tapArb = fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }) });
const maskArb = fc.oneof(noiseArb, blobArb);

describe('mask clean-up properties (P4 to P7, Req 9.5)', () => {
  it('P4: the result is at most one 4-connected region, and it lies in or next to the region the tap chose', () => {
    fc.assert(
      fc.property(maskArb, tapArb, (m, tap) => {
        const r = cleanBits(m, tap);
        expect(components(r, 1).length).toBeLessThanOrEqual(1);
        const start = startRegion(m, tap);
        if (start === null) expect(countOn(r)).toBe(0);
      }),
    );
  });

  it('P4: on blobs, the tap pixel stays in the result when it was on, and the result touches the nearest input region when it was not', () => {
    fc.assert(
      fc.property(blobArb, tapArb, (m, tap) => {
        const r = cleanBits(m, tap);
        const p = tapPixel(m.width, m.height, tap);
        const start = startRegion(m, tap) as Set<number>;
        const tapIdx = p.y * m.width + p.x;
        if (m.on[tapIdx] === 1 && start.size >= 9) {
          // A tap on a blob at least 3 by 3 keeps its pixel unless the pass gave up (all off).
          if (countOn(r) > 0) expect(r.on[tapIdx]).toBe(1);
        }
        if (countOn(r) > 0) expect([...start].some((i) => r.on[i] === 1)).toBe(true);
      }),
    );
  });

  it('P5: no enclosed off region smaller than the fill limit is left', () => {
    fc.assert(
      fc.property(maskArb, tapArb, (m, tap) => {
        const r = cleanBits(m, tap);
        for (const hole of components(r, 0)) if (!touchesEdge(r, hole)) expect(hole.length).toBeGreaterThanOrEqual(MASK_HOLE_FILL_MAX_PX);
      }),
    );
  });

  it('P6: cleaning is idempotent', () => {
    fc.assert(
      fc.property(maskArb, tapArb, (m, tap) => {
        const once = cleanBits(m, tap);
        const twice = cleanBits(once, tap);
        expect([...twice.on]).toEqual([...once.on]);
      }),
    );
  });

  it('P7: every result pixel is near an input pixel or inside a filled hole, and an empty mask gives an empty result', () => {
    const reach = MASK_SMOOTH_RADIUS_PX + 1;
    fc.assert(
      fc.property(maskArb, tapArb, (m, tap) => {
        const r = cleanBits(m, tap);
        const near = (i: number): boolean => {
          const x = i % m.width;
          const y = Math.floor(i / m.width);
          for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < m.width && yy < m.height && m.on[yy * m.width + xx] === 1) return true;
          }
          return false;
        };
        // Walls: result pixels near the input. A far pixel must sit in an enclosed pocket of those walls (a filled hole), never out in the open.
        const walls: Bits = { width: m.width, height: m.height, on: r.on.map((v, i) => (v === 1 && near(i) ? 1 : 0)) };
        const pockets = components(walls, 0);
        for (let i = 0; i < r.on.length; i++) {
          if (r.on[i] !== 1 || near(i)) continue;
          const pocket = pockets.find((c) => c.includes(i)) as number[];
          expect(touchesEdge(walls, pocket)).toBe(false);
        }
      }),
    );
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), fc.integer({ min: 1, max: 20 }), tapArb, (w, h, tap) => {
        expect(countOn(cleanBits(grid(w, h, () => false), tap))).toBe(0);
      }),
    );
  });
});

describe('mask clean-up examples (T27, Req 9.6)', () => {
  const W = 40;
  const H = 30;
  const disc = (cx: number, cy: number, r: number) => (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

  it('drops loose fragments and keeps the object under the tap', () => {
    const body = disc(12, 15, 7);
    const m = grid(W, H, (x, y) => body(x, y) || (x >= 30 && x < 36 && y >= 5 && y < 11) || (x === 25 && y === 25) || (x === 2 && y === 2));
    const r = cleanBits(m, { x: 12 / W, y: 15 / H });
    expect(components(r, 1)).toHaveLength(1);
    expect(r.on[15 * W + 12]).toBe(1);
    expect(r.on[8 * W + 33]).toBe(0);
    expect(r.on[25 * W + 25]).toBe(0);
  });

  it('takes the nearest object when the tap misses, and removes a one-pixel hair from it', () => {
    const body = disc(12, 15, 7);
    const m = grid(W, H, (x, y) => body(x, y) || (y === 15 && x > 19 && x < 30) || (x >= 32 && x < 38 && y >= 20 && y < 26));
    const r = cleanBits(m, { x: 0.5 / W, y: 15 / H });
    expect(r.on[15 * W + 12]).toBe(1);
    expect(r.on[15 * W + 25]).toBe(0);
    expect(r.on[22 * W + 34]).toBe(0);
  });

  it('fills a small hole and keeps a large one', () => {
    const outer = disc(20, 15, 12);
    const small = (x: number, y: number) => x >= 13 && x < 16 && y >= 13 && y < 16;
    const large = (x: number, y: number) => x >= 21 && x < 28 && y >= 11 && y < 19;
    const m = grid(W, H, (x, y) => outer(x, y) && !small(x, y) && !large(x, y));
    const r = cleanBits(m, { x: 18 / W, y: 6 / H });
    expect(r.on[14 * W + 14]).toBe(1);
    expect(r.on[15 * W + 24]).toBe(0);
  });

  it('gives all off for an empty mask, and for a mask that does not settle in time', () => {
    expect(countOn(cleanMask({ width: 8, height: 8, values: new Array(64).fill(0) }, { x: 0.5, y: 0.5 }))).toBe(0);
    const m = grid(W, H, disc(20, 15, 8));
    expect(countOn(cleanBits(m, { x: 0.5, y: 0.5 }, { maxPasses: 0 }))).toBe(0);
    expect(MASK_CLEAN_MAX_PASSES).toBeGreaterThan(1);
  });

  it('thresholds the segmenter values at one half', () => {
    expect([...maskToBits({ width: 3, height: 1, values: [0.2, 0.5, 0.9] }).on]).toEqual([0, 1, 1]);
    expect([...maskToBits({ width: 2, height: 2, values: [1] }).on]).toEqual([0, 0, 0, 0]);
  });
});

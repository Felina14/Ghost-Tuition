import { MASK_CLEAN_MAX_PASSES, MASK_HOLE_FILL_MAX_PX, MASK_PIXEL_THRESHOLD, MASK_SMOOTH_RADIUS_PX } from '../constants';
import { tapPixel } from './geometry';
import type { MaskData, TapPoint } from './types';

/** A binary mask: `on[i]` is 1 for a foreground pixel and 0 otherwise, row-major, `width * height` long. */
export interface Bits {
  readonly width: number;
  readonly height: number;
  readonly on: Uint8Array;
}

/** The clean-up limits, all in mask pixels. Absent: the named constants. */
export interface CleanOptions {
  readonly smoothRadius?: number;
  readonly holeFillMax?: number;
  readonly maxPasses?: number;
}

/** The segmenter's mask as bits: a pixel is on when its value is at least `threshold`. A mask with too few values gives all off. */
export function maskToBits(mask: MaskData, threshold: number = MASK_PIXEL_THRESHOLD): Bits {
  const w = Math.max(0, Math.floor(mask.width));
  const h = Math.max(0, Math.floor(mask.height));
  const on = new Uint8Array(w * h);
  if (mask.values.length >= w * h) for (let i = 0; i < w * h; i++) on[i] = (mask.values[i] as number) >= threshold ? 1 : 0;
  return { width: w, height: h, on };
}

/** Bits as a mask the rest of the Cutter reads (values 0 and 1). */
export function bitsToMask(bits: Bits): MaskData {
  return { width: bits.width, height: bits.height, values: bits.on };
}

/** Number of on pixels. */
export function countOn(bits: Bits): number {
  let n = 0;
  for (let i = 0; i < bits.on.length; i++) n += bits.on[i] as number;
  return n;
}

/**
 * Labels the 4-connected regions of pixels whose `on` value equals `value`. Returns the label of every pixel (-1 for the other value) and
 * the size of each region and whether it touches the grid edge.
 */
function label(b: Bits, value: 0 | 1): { readonly labels: Int32Array; readonly sizes: number[]; readonly edge: boolean[] } {
  const { width: w, height: h, on } = b;
  const labels = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const edge: boolean[] = [];
  const queue = new Int32Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (on[start] !== value || labels[start] !== -1) continue;
    const id = sizes.length;
    let head = 0;
    let tail = 0;
    let size = 0;
    let touches = false;
    labels[start] = id;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++] as number;
      size += 1;
      const x = i % w;
      const y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      const visit = (j: number): void => {
        if (on[j] === value && labels[j] === -1) {
          labels[j] = id;
          queue[tail++] = j;
        }
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    sizes.push(size);
    edge.push(touches);
  }
  return { labels, sizes, edge };
}

/**
 * Keeps only the 4-connected region under the tap pixel, or, when that pixel is off, the region with the on pixel nearest to it (straight-line
 * distance; a tie goes to the pixel that comes first in row-major order, so the choice is deterministic). No on pixel gives all off.
 */
export function selectRegion(b: Bits, tap: { readonly x: number; readonly y: number }): Bits {
  const { width: w, height: h, on } = b;
  const out = new Uint8Array(w * h);
  if (w === 0 || h === 0) return { width: w, height: h, on: out };
  let seed = tap.y * w + tap.x;
  if (on[seed] !== 1) {
    seed = -1;
    let best = Infinity;
    for (let i = 0; i < w * h; i++) {
      if (on[i] !== 1) continue;
      const x = i % w;
      const d = (x - tap.x) ** 2 + ((i - x) / w - tap.y) ** 2;
      if (d < best) {
        best = d;
        seed = i;
      }
    }
    if (seed < 0) return { width: w, height: h, on: out };
  }
  const { labels } = label(b, 1);
  const keep = labels[seed];
  for (let i = 0; i < w * h; i++) if (labels[i] === keep) out[i] = 1;
  return { width: w, height: h, on: out };
}

/**
 * One pass of a square (2r+1) minimum (erode) or maximum (dilate). Outside the grid the nearest edge pixel is repeated, so an object that
 * touches the edge of the photo is not eaten from that side by the closing. Separable, so it is O(n r).
 */
function morph(b: Bits, r: number, kind: 'erode' | 'dilate'): Bits {
  const { width: w, height: h } = b;
  if (r <= 0) return { width: w, height: h, on: b.on.slice() };
  const want = kind === 'erode' ? 0 : 1;
  const rows = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = false;
      for (let k = -r; k <= r && !hit; k++) {
        const xx = x + k;
        const v = b.on[y * w + Math.min(w - 1, Math.max(0, xx))] as number;
        if (v === want) hit = true;
      }
      rows[y * w + x] = hit ? want : 1 - want;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = false;
      for (let k = -r; k <= r && !hit; k++) {
        const yy = y + k;
        const v = rows[Math.min(h - 1, Math.max(0, yy)) * w + x] as number;
        if (v === want) hit = true;
      }
      out[y * w + x] = hit ? want : 1 - want;
    }
  }
  return { width: w, height: h, on: out };
}

/** Opening then closing with a (2r+1) square: removes hairs and specks thinner than the square, then closes gaps narrower than it. */
export function smooth(b: Bits, r: number): Bits {
  const opened = morph(morph(b, r, 'erode'), r, 'dilate');
  return morph(morph(opened, r, 'dilate'), r, 'erode');
}

/** Turns on every 4-connected off region that does not touch the grid edge and has fewer than `max` pixels. */
export function fillHoles(b: Bits, max: number): Bits {
  const { labels, sizes, edge } = label(b, 0);
  const on = b.on.slice();
  for (let i = 0; i < on.length; i++) {
    const id = labels[i] as number;
    if (id >= 0 && !(edge[id] as boolean) && (sizes[id] as number) < max) on[i] = 1;
  }
  return { width: b.width, height: b.height, on };
}

const same = (a: Bits, b: Bits): boolean => a.on.length === b.on.length && a.on.every((v, i) => v === b.on[i]);

/**
 * Cleans a mask before it becomes a sticker (photo-run-polish Req 9): keep the region under the tap (or nearest to it), smooth its edge,
 * keep that region again (smoothing can split it), and fill its small holes. The pass repeats until nothing changes, so the result is a fixed
 * point and cleaning it again changes nothing. A mask that has not settled after `maxPasses` gives all off, which the Cutter treats as no
 * mask. Pure: same bits and tap, same result.
 */
export function cleanBits(bits: Bits, tap: TapPoint, opts: CleanOptions = {}): Bits {
  const r = opts.smoothRadius ?? MASK_SMOOTH_RADIUS_PX;
  const holeMax = opts.holeFillMax ?? MASK_HOLE_FILL_MAX_PX;
  const passes = opts.maxPasses ?? MASK_CLEAN_MAX_PASSES;
  const { width: w, height: h } = bits;
  if (w === 0 || h === 0) return { width: w, height: h, on: new Uint8Array(0) };
  const p = tapPixel(w, h, tap);
  let current = bits;
  for (let k = 0; k < passes; k++) {
    const next = fillHoles(selectRegion(smooth(selectRegion(current, p), r), p), holeMax);
    if (same(next, current)) return next;
    current = next;
  }
  return { width: w, height: h, on: new Uint8Array(w * h) };
}

/** `cleanBits` for the segmenter's mask, thresholded at MASK_PIXEL_THRESHOLD. */
export function cleanMask(mask: MaskData, tap: TapPoint, opts: CleanOptions = {}): Bits {
  return cleanBits(maskToBits(mask), tap, opts);
}

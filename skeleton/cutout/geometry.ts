import { CROP_FRACTION, CROP_RADIUS_FRACTION, MASK_PIXEL_THRESHOLD, OUTLINE_PX, OUTLINE_STEPS } from '../constants';
import type { Bits } from './clean';
import type { MaskData, MaskShape, MaskStats, Rect, RgbaImage, TapPoint } from './types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A tap with NaN or out-of-range parts is pulled into 0..1 (NaN becomes the centre). */
export function clampTap(tap: TapPoint): TapPoint {
  return { x: Number.isFinite(tap.x) ? clamp(tap.x, 0, 1) : 0.5, y: Number.isFinite(tap.y) ? clamp(tap.y, 0, 1) : 0.5 };
}

/** The pixel a tap lands on in a w by h image. */
export function tapPixel(w: number, h: number, tap: TapPoint): { x: number; y: number } {
  const t = clampTap(tap);
  return { x: Math.min(w - 1, Math.floor(t.x * w)), y: Math.min(h - 1, Math.floor(t.y * h)) };
}

/**
 * The rounded-crop rectangle: a square of CROP_FRACTION of the shorter side, centred on the tap and shifted to stay
 * inside the image. It always lies inside the image and contains the tap pixel (Req 1.4 to 1.9).
 */
export function cropRect(w: number, h: number, tap: TapPoint): Rect {
  const side = Math.max(1, Math.min(w, h, Math.round(Math.min(w, h) * CROP_FRACTION)));
  const p = tapPixel(w, h, tap);
  const x = clamp(Math.round(p.x - side / 2), 0, w - side);
  const y = clamp(Math.round(p.y - side / 2), 0, h - side);
  return { x, y, w: side, h: side };
}

/** The ring of offsets for the outline: `steps` points at distance `radius` from the origin. */
export function outlineOffsets(radius: number = OUTLINE_PX, steps: number = OUTLINE_STEPS): readonly { readonly dx: number; readonly dy: number }[] {
  return Array.from({ length: steps }, (_, k) => {
    const a = (2 * Math.PI * k) / steps;
    return { dx: radius * Math.cos(a), dy: radius * Math.sin(a) };
  });
}

/** Counts foreground mask pixels (value at or above `threshold`). */
export function maskStats(mask: MaskData, threshold: number = MASK_PIXEL_THRESHOLD): MaskStats {
  let foreground = 0;
  const total = mask.values.length;
  for (let i = 0; i < total; i++) if ((mask.values[i] as number) >= threshold) foreground++;
  return { foreground, total };
}

/** The mask as a 0/255 alpha plane of w by h (nearest neighbour). An empty mask gives all zero. */
export function maskToAlpha(mask: MaskData, w: number, h: number, threshold: number = MASK_PIXEL_THRESHOLD): Uint8Array {
  const out = new Uint8Array(w * h);
  if (mask.width <= 0 || mask.height <= 0 || mask.values.length < mask.width * mask.height) return out;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(mask.height - 1, Math.floor(((y + 0.5) * mask.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(mask.width - 1, Math.floor(((x + 0.5) * mask.width) / w));
      if ((mask.values[sy * mask.width + sx] as number) >= threshold) out[y * w + x] = 255;
    }
  }
  return out;
}

/** A 0/255 alpha plane of a rounded rectangle `rect` inside a w by h image, corner radius CROP_RADIUS_FRACTION of its side. */
export function roundedRectAlpha(w: number, h: number, rect: Rect): Uint8Array {
  const out = new Uint8Array(w * h);
  const r = Math.min(rect.w, rect.h) * CROP_RADIUS_FRACTION;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const px = x + 0.5 - rect.x;
      const py = y + 0.5 - rect.y;
      const cx = px < r ? r : px > rect.w - r ? rect.w - r : px;
      const cy = py < r ? r : py > rect.h - r ? rect.h - r : py;
      if ((px - cx) ** 2 + (py - cy) ** 2 <= r * r) out[y * w + x] = 255;
    }
  }
  return out;
}

/** The bounding box of the non-zero alpha pixels, or null when there are none. */
export function alphaBounds(alpha: Uint8Array, w: number, h: number): Rect | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((alpha[y * w + x] as number) === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Copies `rect` out of `img`, with the alpha channel taken from `alpha` (a w by h plane) where it is 0 or 255. */
export function cutOut(img: RgbaImage, alpha: Uint8Array, rect: Rect): RgbaImage {
  const data = new Uint8ClampedArray(rect.w * rect.h * 4);
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      const si = (rect.y + y) * img.width + rect.x + x;
      const di = (y * rect.w + x) * 4;
      data[di] = img.data[si * 4] as number;
      data[di + 1] = img.data[si * 4 + 1] as number;
      data[di + 2] = img.data[si * 4 + 2] as number;
      data[di + 3] = alpha[si] as number;
    }
  }
  return { width: rect.w, height: rect.h, data };
}

/** Shrinks `img` (nearest neighbour) so its longer side is at most `maxSide`. Never enlarges. */
export function scaleToFit(img: RgbaImage, maxSide: number): RgbaImage {
  const longest = Math.max(img.width, img.height);
  if (longest <= maxSide) return img;
  const k = maxSide / longest;
  const w = Math.max(1, Math.round(img.width * k));
  const h = Math.max(1, Math.round(img.height * k));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(((y + 0.5) * img.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(((x + 0.5) * img.width) / w));
      const si = (sy * img.width + sx) * 4;
      const di = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) data[di + c] = img.data[si + c] as number;
    }
  }
  return { width: w, height: h, data };
}

/**
 * Adds the white outline: the sticker's opaque pixels are stamped in white at every ring offset, then the sticker is
 * drawn on top, inside a transparent margin of `pad` pixels. The same function outlines a mask sticker and a rounded crop
 * (Req 1.9).
 */
export function addOutline(img: RgbaImage, pad: number, offsets: readonly { readonly dx: number; readonly dy: number }[]): RgbaImage {
  const w = img.width + 2 * pad;
  const h = img.height + 2 * pad;
  const data = new Uint8ClampedArray(w * h * 4);
  const steps = offsets.map((o) => ({ dx: Math.round(o.dx), dy: Math.round(o.dy) }));
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if ((img.data[(y * img.width + x) * 4 + 3] as number) === 0) continue;
      for (const o of steps) {
        const ox = x + pad + o.dx;
        const oy = y + pad + o.dy;
        if (ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
        const di = (oy * w + ox) * 4;
        data[di] = data[di + 1] = data[di + 2] = data[di + 3] = 255;
      }
    }
  }
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const si = (y * img.width + x) * 4;
      if ((img.data[si + 3] as number) === 0) continue;
      const di = ((y + pad) * w + x + pad) * 4;
      for (let c = 0; c < 4; c++) data[di + c] = img.data[si + c] as number;
    }
  }
  return { width: w, height: h, data };
}

/** A 0/255 alpha plane as an opaque grey-scale image (for the check page). */
export function alphaToGrey(alpha: Uint8Array, w: number, h: number): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = alpha[i] as number;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data };
}

/**
 * The shape of a binary mask (photo-run-polish Req 10), or null when no pixel is on. The perimeter is the number of pixel sides between an on
 * pixel and an off pixel or the grid edge, times pi/4: the side count measures a circle of radius r as about 8r, and pi/4 turns that into its
 * real length 2*pi*r, so a disc scores about 4*pi. Pure, and the same wherever the shape sits in the grid.
 */
export function maskShape(bits: Bits): MaskShape | null {
  const { width: w, height: h, on } = bits;
  let area = 0;
  let edges = 0;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (on[y * w + x] !== 1) continue;
      area += 1;
      if (x === 0 || on[y * w + x - 1] !== 1) edges += 1;
      if (x === w - 1 || on[y * w + x + 1] !== 1) edges += 1;
      if (y === 0 || on[(y - 1) * w + x] !== 1) edges += 1;
      if (y === h - 1 || on[(y + 1) * w + x] !== 1) edges += 1;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  if (area === 0) return null;
  const total = w * h;
  const perimeter = edges * (Math.PI / 4);
  return { coverage: area / total, bboxCoverage: ((x1 - x0 + 1) * (y1 - y0 + 1)) / total, raggedRatio: (perimeter * perimeter) / area };
}

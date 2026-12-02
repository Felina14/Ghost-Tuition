import { describe, expect, it } from 'vitest';
import { MASK_MAX_BBOX_COVERAGE, MASK_MAX_RAGGED_RATIO } from '../constants';
import { cleanMask } from './clean';
import { maskShape } from './geometry';
import { cutSticker } from './sticker';
import type { CutIO, MaskData, MaskShape, RgbaImage, SegmenterLike, TapPoint } from './types';

// photo-run-polish task 6.5 (T30, Req 10.5): synthetic masks on a 128 by 128 grid, built in code (no photo file). They stand in for the
// real-photo evidence: a cloth ghost and a pumpkin pile cut cleanly, and a spider tapped on a busy house came out as a ragged blob.
// Whether the limits suit real photos is checked by a person on the dev check page, not here.

const N = 128;
type Shape = (x: number, y: number) => boolean;
const mask = (f: Shape): MaskData => ({ width: N, height: N, values: Array.from({ length: N * N }, (_, i) => (f(i % N, Math.floor(i / N)) ? 1 : 0)) });
const disc = (cx: number, cy: number, r: number): Shape => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
/** Distance from (x, y) to the segment from (ax, ay) to (bx, by). */
const segDist = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

const SYNTHETIC: Readonly<Record<'disc' | 'ghost' | 'pumpkins' | 'ragged' | 'house', { readonly shape: Shape; readonly tap: TapPoint }>> = {
  /** A clean disc. */
  disc: { shape: disc(64, 64, 20), tap: { x: 0.5, y: 0.5 } },
  /** A cloth ghost: a round head, a body with a wavy hem, and two small arm bumps. */
  ghost: {
    shape: (x, y) => disc(64, 44, 18)(x, y) || (x >= 46 && x <= 82 && y >= 44 && y <= 82 + 3 * Math.sin((x - 46) / 3)) || disc(44, 60, 5)(x, y) || disc(84, 60, 5)(x, y),
    tap: { x: 0.5, y: 0.45 },
  },
  /** A pile of three pumpkins, overlapping. */
  pumpkins: { shape: (x, y) => disc(50, 76, 15)(x, y) || disc(78, 76, 15)(x, y) || disc(64, 54, 14)(x, y), tap: { x: 0.5, y: 0.5 } },
  /**
   * A spider tapped on a decorated house: a round body with sixteen jagged teeth and eight long legs 6 px wide, so the clean-up's
   * radius-1 smoothing cannot remove the raggedness. Loose specks and a far patch (lights, pumpkins) are dropped by the clean-up first.
   */
  ragged: {
    shape: (x, y) => {
      const a = Math.atan2(y - 64, x - 64);
      const r = Math.hypot(x - 64, y - 64);
      const teeth = r <= 18 + (Math.floor(((a + Math.PI) / (2 * Math.PI)) * 32) % 2 === 0 ? 3 : 0);
      let legs = false;
      for (let k = 0; k < 8; k++) {
        const t = (k * Math.PI) / 4 + Math.PI / 8;
        legs ||= segDist(x, y, 64, 64, 64 + 40 * Math.cos(t), 64 + 40 * Math.sin(t)) <= 3;
      }
      const specks = (x % 17 === 3 && y % 19 === 5) || (x >= 2 && x < 14 && y >= 110 && y < 124);
      return teeth || legs || specks;
    },
    tap: { x: 0.5, y: 0.5 },
  },
  /** A tap that took the whole front of a house: a 90 by 80 block, 44% of the photo. */
  house: { shape: (x, y) => x >= 19 && x < 109 && y >= 24 && y < 104, tap: { x: 0.5, y: 0.5 } },
};

const io: CutIO<RgbaImage> = {
  prepare: () => ({ pixels: { width: N, height: N, data: new Uint8ClampedArray(N * N * 4).fill(128) }, source: {} as unknown as TexImageSource }),
  toImage: async (p) => p,
};
const seg = (m: MaskData): SegmenterLike => ({ segment: () => m, close: () => undefined });
const cleanedShape = (k: keyof typeof SYNTHETIC): MaskShape => maskShape(cleanMask(mask(SYNTHETIC[k].shape), SYNTHETIC[k].tap)) as MaskShape;

describe('stricter fallback on synthetic masks (T30, Req 10.5, 10.7)', () => {
  it('cuts the clean objects: a disc, a cloth ghost and a pumpkin pile', async () => {
    for (const k of ['disc', 'ghost', 'pumpkins'] as const) {
      const r = await cutSticker({} as TexImageSource, SYNTHETIC[k].tap, { io, segmenter: seg(mask(SYNTHETIC[k].shape)) });
      expect(r.record, k).toMatchObject({ usedFallback: false, reason: null });
      expect(cleanedShape(k).raggedRatio, k).toBeLessThan(MASK_MAX_RAGGED_RATIO * 0.75);
    }
  });

  it('falls back with reason ragged for the spider-like blob, after the clean-up dropped its loose bits', async () => {
    const r = await cutSticker({} as TexImageSource, SYNTHETIC.ragged.tap, { io, segmenter: seg(mask(SYNTHETIC.ragged.shape)) });
    expect(r.record).toMatchObject({ usedFallback: true, reason: 'ragged' });
    const s = cleanedShape('ragged');
    expect(s.raggedRatio).toBeGreaterThan(MASK_MAX_RAGGED_RATIO * 1.5);
    expect(s.bboxCoverage).toBeLessThanOrEqual(MASK_MAX_BBOX_COVERAGE);
  });

  it('falls back with reason too_big for the house block (44% of the photo)', async () => {
    const r = await cutSticker({} as TexImageSource, SYNTHETIC.house.tap, { io, segmenter: seg(mask(SYNTHETIC.house.shape)) });
    expect(r.record).toMatchObject({ usedFallback: true, reason: 'too_big' });
    expect(cleanedShape('house').bboxCoverage).toBeCloseTo(7200 / (N * N), 9);
  });

  it('reports the shape the verdict judged and the cleaned mask for the check page', async () => {
    const r = await cutSticker({} as TexImageSource, SYNTHETIC.disc.tap, { io, segmenter: seg(mask(SYNTHETIC.disc.shape)) });
    expect(r.shape).toEqual(cleanedShape('disc'));
    expect(r.cleanedMask?.width).toBe(N);
  });
});

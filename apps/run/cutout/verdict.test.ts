import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MASK_MAX_BBOX_COVERAGE, MASK_MAX_COVERAGE, MASK_MAX_RAGGED_RATIO, MASK_MIN_COVERAGE } from './constants';
import type { Bits } from './clean';
import { maskShape } from './geometry';
import { maskCoverage, maskVerdict } from './verdict';
import type { MaskShape, MaskStats, MaskVerdict } from './types';

/**
 * Independent reference (R8, T29): the reasons and their order written out as explicit interval checks from photo-run Req 1.4 to 1.7 and
 * photo-run-polish Req 10.1, 10.2, 10.7, not by calling the implementation.
 */
const TABLE: readonly { readonly reason: 'tiny' | 'whole_photo' | 'too_big' | 'ragged'; readonly rejects: (s: MaskShape) => boolean }[] = [
  { reason: 'tiny', rejects: (s) => s.coverage < MASK_MIN_COVERAGE },
  { reason: 'whole_photo', rejects: (s) => s.coverage > MASK_MAX_COVERAGE },
  { reason: 'too_big', rejects: (s) => s.bboxCoverage > MASK_MAX_BBOX_COVERAGE },
  { reason: 'ragged', rejects: (s) => s.raggedRatio > MASK_MAX_RAGGED_RATIO },
];
function reference(s: MaskShape | null): MaskVerdict {
  if (s === null) return { kind: 'rounded_crop', reason: 'failure' };
  for (const row of TABLE) if (row.rejects(s)) return { kind: 'rounded_crop', reason: row.reason };
  return { kind: 'use_mask' };
}

const share = fc.double({ min: 0, max: 1, noNaN: true });
const boundary = (v: number) => fc.constantFrom(v, v - 1e-9, v + 1e-9);
const shapeArb: fc.Arbitrary<MaskShape> = fc.record({
  coverage: fc.oneof(share, boundary(MASK_MIN_COVERAGE), boundary(MASK_MAX_COVERAGE)),
  bboxCoverage: fc.oneof(share, boundary(MASK_MAX_BBOX_COVERAGE)),
  raggedRatio: fc.oneof(fc.double({ min: 9, max: 200, noNaN: true }), boundary(MASK_MAX_RAGGED_RATIO)),
});
const statsArb = fc.integer({ min: 0, max: 5000 }).chain((total) => fc.integer({ min: 0, max: total }).map((foreground) => ({ foreground, total })));
const shape = (over: Partial<MaskShape> = {}): MaskShape => ({ coverage: 0.1, bboxCoverage: 0.2, raggedRatio: 15, ...over });

describe('maskVerdict (R8, T29)', () => {
  it('matches the reference table for any shape, boundary values included', () => {
    fc.assert(fc.property(fc.oneof(fc.constant(null), shapeArb), (s) => {
      expect(maskVerdict(s)).toEqual(reference(s));
    }));
  });

  it('gives each reason once by example, and uses a clean mask', () => {
    expect(maskVerdict(null)).toEqual({ kind: 'rounded_crop', reason: 'failure' });
    expect(maskVerdict(shape({ coverage: 0.001 }))).toEqual({ kind: 'rounded_crop', reason: 'tiny' });
    expect(maskVerdict(shape({ coverage: 0.9, bboxCoverage: 1 }))).toEqual({ kind: 'rounded_crop', reason: 'whole_photo' });
    expect(maskVerdict(shape({ bboxCoverage: 0.5 }))).toEqual({ kind: 'rounded_crop', reason: 'too_big' });
    expect(maskVerdict(shape({ raggedRatio: 90 }))).toEqual({ kind: 'rounded_crop', reason: 'ragged' });
    expect(maskVerdict(shape())).toEqual({ kind: 'use_mask' });
  });

  it('keeps the order failure, tiny, whole_photo, too_big, ragged when several limits are crossed', () => {
    expect(maskVerdict(shape({ coverage: 0.001, bboxCoverage: 0.9, raggedRatio: 99 })).kind === 'rounded_crop' && maskVerdict(shape({ coverage: 0.001, bboxCoverage: 0.9, raggedRatio: 99 }))).toMatchObject({ reason: 'tiny' });
    expect(maskVerdict(shape({ coverage: 0.95, bboxCoverage: 1, raggedRatio: 99 }))).toMatchObject({ reason: 'whole_photo' });
    expect(maskVerdict(shape({ bboxCoverage: 0.6, raggedRatio: 99 }))).toMatchObject({ reason: 'too_big' });
  });

  it('keeps a mask exactly at each limit', () => {
    expect(maskVerdict(shape({ coverage: MASK_MIN_COVERAGE }))).toEqual({ kind: 'use_mask' });
    expect(maskVerdict(shape({ coverage: MASK_MAX_COVERAGE, bboxCoverage: MASK_MAX_BBOX_COVERAGE }))).toEqual({ kind: 'use_mask' });
    expect(maskVerdict(shape({ raggedRatio: MASK_MAX_RAGGED_RATIO }))).toEqual({ kind: 'use_mask' });
  });

  it('treats a shape with a number that is not finite as rejected, never as usable', () => {
    expect(maskVerdict(shape({ coverage: Number.NaN })).kind).toBe('rounded_crop');
    expect(maskVerdict(shape({ raggedRatio: Number.NaN })).kind).toBe('rounded_crop');
  });

  it('is a pure function of the shape', () => {
    fc.assert(fc.property(shapeArb, (s) => {
      expect(maskVerdict(s)).toEqual(maskVerdict({ ...s }));
    }));
  });
});

const W = 64;
const H = 48;
const grid = (w: number, h: number, f: (x: number, y: number) => boolean): Bits => {
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[y * w + x] = f(x, y) ? 1 : 0;
  return { width: w, height: h, on };
};

describe('maskShape (T28, Req 10.6)', () => {
  it('measures a disc as about 4*pi and a square as about pi^2', () => {
    // The side-count estimate reads a pixel disc a little high, more so for small discs (about 15% at radius 8, 9% at 10, 5% at 22):
    // segmenter masks are about 512 px, where a sticker-sized object is well above radius 10.
    for (const r of [10, 15, 22]) {
      const d = maskShape(grid(64, 64, (x, y) => (x - 32) ** 2 + (y - 32) ** 2 <= r * r)) as MaskShape;
      expect(Math.abs(d.raggedRatio - 4 * Math.PI) / (4 * Math.PI)).toBeLessThan(0.1);
    }
    const sq = maskShape(grid(W, H, (x, y) => x >= 10 && x < 30 && y >= 10 && y < 30)) as MaskShape;
    expect(sq.raggedRatio).toBeCloseTo(Math.PI ** 2, 9);
  });

  it('measures a ragged shape (thin arms) far above the limit', () => {
    const body = (x: number, y: number) => (x - 32) ** 2 + (y - 24) ** 2 <= 36;
    const arms = (x: number, y: number) => (Math.abs(y - 24) <= 1 && x > 4 && x < 60) || (Math.abs(x - 32) <= 1 && y > 2 && y < 46) || (Math.abs(x - 32 - (y - 24)) <= 1 && x > 14 && x < 50);
    expect((maskShape(grid(W, H, (x, y) => body(x, y) || arms(x, y))) as MaskShape).raggedRatio).toBeGreaterThan(MASK_MAX_RAGGED_RATIO);
  });

  it('gives the exact coverage and box coverage of a known shape, and null for an empty mask', () => {
    const s = maskShape(grid(W, H, (x, y) => (x >= 4 && x < 12 && y >= 4 && y < 10) || (x === 40 && y === 30))) as MaskShape;
    expect(s.coverage).toBe(49 / (W * H));
    expect(s.bboxCoverage).toBe((37 * 27) / (W * H));
    expect(maskShape(grid(W, H, () => false))).toBeNull();
  });

  it('P8: moving the cleaned mask inside the photo changes neither its shape nor the verdict', () => {
    const blob = fc.array(fc.record({ x: fc.integer({ min: 0, max: 14 }), y: fc.integer({ min: 0, max: 14 }), r: fc.integer({ min: 1, max: 5 }) }), { minLength: 1, maxLength: 4 });
    fc.assert(
      fc.property(blob, fc.integer({ min: 0, max: 34 }), fc.integer({ min: 0, max: 18 }), (discs, dx, dy) => {
        // Centres at least 5 from the top-left edge, so a disc of radius up to 5 is never cut by the grid edge before or after the move.
        const inside = (x: number, y: number) => discs.some((d) => (x - d.x - 5) ** 2 + (y - d.y - 5) ** 2 <= d.r * d.r);
        const a = maskShape(grid(W, H, inside));
        const b = maskShape(grid(W, H, (x, y) => inside(x - dx, y - dy)));
        expect(b).toEqual(a);
        expect(maskVerdict(b)).toEqual(maskVerdict(a));
      }),
    );
  });
});

describe('maskCoverage (R9)', () => {
  it('is foreground over total, within 0..1', () => {
    fc.assert(
      fc.property(statsArb, (s: MaskStats) => {
        const c = maskCoverage(s);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
        expect(c).toBe(s.total === 0 ? 0 : s.foreground / s.total);
      }),
    );
  });
});

describe('P60 golden verdicts (written out by hand, not computed by the implementation)', () => {
  const golden: readonly [string, MaskShape | null, MaskVerdict][] = [
    ['a clean subject', { coverage: 0.1, bboxCoverage: 0.2, raggedRatio: 15 }, { kind: 'use_mask' }],
    ['a speck', { coverage: 0.005, bboxCoverage: 0.01, raggedRatio: 15 }, { kind: 'rounded_crop', reason: 'tiny' }],
    ['the whole photo', { coverage: 0.9, bboxCoverage: 1, raggedRatio: 15 }, { kind: 'rounded_crop', reason: 'whole_photo' }],
    ['a scene (box over 40%)', { coverage: 0.3, bboxCoverage: 0.5, raggedRatio: 15 }, { kind: 'rounded_crop', reason: 'too_big' }],
    ['a ragged blob', { coverage: 0.1, bboxCoverage: 0.2, raggedRatio: 100 }, { kind: 'rounded_crop', reason: 'ragged' }],
    ['no mask', null, { kind: 'rounded_crop', reason: 'failure' }],
  ];
  it.each(golden)('%s', (_name, s, expected) => {
    expect(maskVerdict(s)).toEqual(expected);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boxAspectArb, mirrorArb, rawXArb, streamAspectArb } from '../../tests/arbitraries';
import { SIDE_BORDER_TOLERANCE, STREAM_ASPECT_FALLBACK, STREAM_ASPECT_MAX, STREAM_ASPECT_MIN, ZONE_MAX_BANDS } from '../constants';
import { displayBand, frameRect, rawXToBoxX, sideOfDisplayX, sideOfRawX, toDisplayX, zoneAt, zoneIndexAtRawX } from './convention';

// camera-mirror-fix, task 3.2: the one coordinate convention. Raw frame: the learner's right hand is on the image's left. Displayed frame: mirrored.
// Zone 0 is the learner's right. The expected values below are written by hand from that convention, not computed by the code under test.

const TOL = SIDE_BORDER_TOLERANCE;

describe('toDisplayX', () => {
  it('flips only when mirrored, and flipping twice gives the input back', () => {
    expect([0, 0.25, 0.5, 1].map((x) => toDisplayX(x, true))).toEqual([1, 0.75, 0.5, 0]);
    expect([0, 0.25, 0.5, 1].map((x) => toDisplayX(x, false))).toEqual([0, 0.25, 0.5, 1]);
    fc.assert(
      fc.property(rawXArb, (x) => {
        expect(toDisplayX(toDisplayX(x, true), true)).toBeCloseTo(x, 12);
      }),
    );
  });
});

describe('edges: 0, 1/3, 1/2, 2/3, 1', () => {
  it('sideOfRawX: the image-left is the learner\'s right, the image-right the learner\'s left, the middle is undecided', () => {
    expect([0, 0.1, 0.3, 0.4].map(sideOfRawX)).toEqual(['right', 'right', 'right', 'right']);
    expect([0.6, 0.7, 0.9, 1].map(sideOfRawX)).toEqual(['left', 'left', 'left', 'left']);
    expect(sideOfRawX(0.5)).toBeNull();
    expect(sideOfRawX(0.5 - TOL / 2)).toBeNull();
    expect(sideOfRawX(0.5 + TOL / 2)).toBeNull();
    expect(sideOfRawX(0.5 - TOL * 1.01)).toBe('right');
    expect(sideOfRawX(0.5 + TOL * 1.01)).toBe('left');
    expect([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].map(sideOfRawX)).toEqual([null, null, null]);
  });

  it('zoneIndexAtRawX with 3 zones: 0 at the image-left, 2 at the image-right, undecided at 1/3 and 2/3', () => {
    expect([0, 1 / 6, 0.3].map((x) => zoneIndexAtRawX(x, 3))).toEqual([0, 0, 0]);
    expect(zoneIndexAtRawX(1 / 3, 3)).toBeNull();
    expect([0.4, 0.5, 0.6].map((x) => zoneIndexAtRawX(x, 3))).toEqual([1, 1, 1]);
    expect(zoneIndexAtRawX(2 / 3, 3)).toBeNull();
    expect([0.7, 5 / 6, 1].map((x) => zoneIndexAtRawX(x, 3))).toEqual([2, 2, 2]);
    expect(zoneIndexAtRawX(-0.5, 3)).toBe(0); // outside the frame clamps to the nearest zone
    expect(zoneIndexAtRawX(1.5, 3)).toBe(2);
  });

  it('zoneIndexAtRawX: one zone has no edges, and bad input is undecided', () => {
    expect([0, 0.5, 1].map((x) => zoneIndexAtRawX(x, 1))).toEqual([0, 0, 0]);
    expect(zoneIndexAtRawX(Number.NaN, 3)).toBeNull();
    expect(zoneIndexAtRawX(0.2, 0)).toBeNull();
    expect(zoneIndexAtRawX(0.2, 2.5)).toBeNull();
  });

  it('sideOfDisplayX is the side of the raw x behind a displayed x', () => {
    // Mirrored: a point on the right of the preview is the learner's right hand. Unmirrored: the right of the image is the learner's left.
    expect(sideOfDisplayX(0.8, true)).toBe('right');
    expect(sideOfDisplayX(0.2, true)).toBe('left');
    expect(sideOfDisplayX(0.8, false)).toBe('left');
    expect(sideOfDisplayX(0.2, false)).toBe('right');
    expect(sideOfDisplayX(0.5, true)).toBeNull();
  });
});

describe('displayBand', () => {
  it('for 1 to ZONE_MAX_BANDS bands, band 0 is the rightmost when mirrored and the leftmost when not, and the bands tile 0..1', () => {
    for (let n = 1; n <= ZONE_MAX_BANDS; n++) {
      for (const mirrored of [true, false]) {
        const bands = Array.from({ length: n }, (_, i) => displayBand(i, n, mirrored));
        for (const [lo, hi] of bands) expect(lo).toBeLessThan(hi);
        const sorted = [...bands].sort((a, b) => a[0] - b[0]);
        expect(sorted[0]?.[0]).toBeCloseTo(0, 12);
        expect(sorted[n - 1]?.[1]).toBeCloseTo(1, 12);
        for (let k = 1; k < n; k++) expect(sorted[k]?.[0]).toBeCloseTo(sorted[k - 1]?.[1] as number, 12);
        if (mirrored) expect(bands[0]?.[1]).toBeCloseTo(1, 12);
        else expect(bands[0]?.[0]).toBeCloseTo(0, 12);
      }
    }
  });

  it('three bands mirrored: ones on the right third, hundreds on the left third', () => {
    const [ones, tens, hundreds] = [0, 1, 2].map((i) => displayBand(i, 3, true));
    expect(ones?.[0]).toBeCloseTo(2 / 3, 12);
    expect(ones?.[1]).toBeCloseTo(1, 12);
    expect(tens?.[0]).toBeCloseTo(1 / 3, 12);
    expect(hundreds?.[0]).toBeCloseTo(0, 12);
    expect(hundreds?.[1]).toBeCloseTo(1 / 3, 12);
  });
});

describe('frameRect', () => {
  it('is the whole box when the stream and the box have the same shape', () => {
    expect(frameRect(4 / 3, 4 / 3)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it('a wider stream than the box has bars above and below, centred', () => {
    const r = frameRect(2, 1);
    expect(r).toEqual({ x: 0, y: 0.25, w: 1, h: 0.5 });
  });
  it('a narrower stream than the box has bars at the sides, centred', () => {
    const r = frameRect(1, 2);
    expect(r).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
  });
  it('a missing stream aspect uses the fallback, and an absurd one is held between the minimum and the maximum', () => {
    expect(frameRect(null, 1)).toEqual(frameRect(STREAM_ASPECT_FALLBACK, 1));
    expect(frameRect(100, 1)).toEqual(frameRect(STREAM_ASPECT_MAX, 1));
    expect(frameRect(0.001, 1)).toEqual(frameRect(STREAM_ASPECT_MIN, 1));
    expect(frameRect(Number.NaN, 1)).toEqual(frameRect(STREAM_ASPECT_FALLBACK, 1));
  });
  it('a bad box aspect gives the whole box', () => {
    for (const b of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(frameRect(1.5, b)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it('the frame always fits inside the box and keeps its shape', () => {
    fc.assert(
      fc.property(streamAspectArb, boxAspectArb, (stream, box) => {
        const r = frameRect(stream, box);
        expect(r.x).toBeGreaterThanOrEqual(-1e-12);
        expect(r.y).toBeGreaterThanOrEqual(-1e-12);
        expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-12);
        expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-12);
        const held = Math.min(STREAM_ASPECT_MAX, Math.max(STREAM_ASPECT_MIN, stream));
        expect((r.w * box) / r.h).toBeCloseTo(held, 9); // the frame's own shape, in box units
      }),
    );
  });
});

describe('zoneAt', () => {
  it('needs the point inside the vertical range as well as a decided zone', () => {
    const zones = { bands: 3, from: 0.4, to: 0.9 };
    expect(zoneAt(0.1, 0.6, zones)).toBe(0);
    expect(zoneAt(0.9, 0.6, zones)).toBe(2);
    expect(zoneAt(0.1, 0.39, zones)).toBeNull();
    expect(zoneAt(0.1, 0.91, zones)).toBeNull();
    expect(zoneAt(0.1, 0.4, zones)).toBe(0); // the range includes its ends
    expect(zoneAt(0.1, Number.NaN, zones)).toBeNull();
    expect(zoneAt(0.1, 0, { bands: 3 })).toBe(0); // no range means the whole height
    expect(zoneAt(0.1, 1, { bands: 3 })).toBe(0);
  });
});

// ---- P-M4: an independent reference table, written by hand ----------------------------------------------------------------------------------
// Columns: raw x, the learner's side, the zone of three, the side of the SCREEN the hand is drawn on when the preview is mirrored, and when it is not.
type Row = readonly [number, 'left' | 'right' | null, number | null, 'left' | 'right', 'left' | 'right'];
const TABLE: readonly Row[] = [
  [0.0, 'right', 0, 'right', 'left'],
  [0.1, 'right', 0, 'right', 'left'],
  [0.2, 'right', 0, 'right', 'left'],
  [0.3, 'right', 0, 'right', 'left'],
  [1 / 3, 'right', null, 'right', 'left'],
  [0.4, 'right', 1, 'right', 'left'],
  [0.46, 'right', 1, 'right', 'left'],
  [0.5, null, 1, 'right', 'right'],
  [0.54, 'left', 1, 'left', 'right'],
  [0.6, 'left', 1, 'left', 'right'],
  [2 / 3, 'left', null, 'left', 'right'],
  [0.7, 'left', 2, 'left', 'right'],
  [0.8, 'left', 2, 'left', 'right'],
  [1.0, 'left', 2, 'left', 'right'],
];
const screenSide = (xDisplay: number): 'left' | 'right' => (xDisplay > 0.5 ? 'right' : 'left');

describe('P-M4: the reference table', () => {
  it('matches side, zone and drawn side for every row, mirrored and not', () => {
    for (const [x, side, zone, mirroredScreen, plainScreen] of TABLE) {
      expect(sideOfRawX(x), `side at ${x}`).toBe(side);
      expect(zoneIndexAtRawX(x, 3), `zone at ${x}`).toBe(zone);
      if (x !== 0.5) {
        expect(screenSide(toDisplayX(x, true)), `mirrored at ${x}`).toBe(mirroredScreen);
        expect(screenSide(toDisplayX(x, false)), `unmirrored at ${x}`).toBe(plainScreen);
      }
    }
  });
  it('the learner\'s side is the side of the mirrored screen it appears on (right hand on the right of the mirror)', () => {
    for (const [x, side, , mirroredScreen] of TABLE) if (side !== null) expect(mirroredScreen, `x ${x}`).toBe(side);
  });
});

// ---- P-M7: borders are undecided, never wrong -----------------------------------------------------------------------------------------------
describe('P-M7: borders are undecided', () => {
  it('within the tolerance of 0.5 there is no side, and within it of a zone edge there is no zone, for any number of zones', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: ZONE_MAX_BANDS }), fc.integer({ min: 1, max: ZONE_MAX_BANDS - 1 }), fc.double({ min: -0.99 * TOL, max: 0.99 * TOL, noNaN: true }), (n, k0, d) => {
        const k = Math.min(k0, n - 1);
        expect(zoneIndexAtRawX(k / n + d, n)).toBeNull();
        expect(sideOfRawX(0.5 + d)).toBeNull();
      }),
    );
  });

  it('away from every border the answer is decided and equals the reference (floor of x times n; below 1/2 is the right hand)', () => {
    fc.assert(
      fc.property(rawXArb, fc.integer({ min: 1, max: ZONE_MAX_BANDS }), (x, n) => {
        const nearEdge = Array.from({ length: n - 1 }, (_, k) => Math.abs(x - (k + 1) / n)).some((d) => d < TOL);
        const zone = zoneIndexAtRawX(x, n);
        if (nearEdge) expect(zone).toBeNull();
        else expect(zone).toBe(Math.min(n - 1, Math.floor(x * n)));
        const side = sideOfRawX(x);
        if (Math.abs(x - 0.5) < TOL) expect(side).toBeNull();
        else expect(side).toBe(x < 0.5 ? 'right' : 'left');
      }),
    );
  });
});

// ---- P-M8 (property part): the drawn band edges equal the judged edges --------------------------------------------------------------------
describe('P-M8: drawn bands equal judged bands', () => {
  it('for any stream and box shape, band count and mirror setting, the box-space edges of a band are rawXToBoxX of its raw edges (1e-9)', () => {
    fc.assert(
      fc.property(streamAspectArb, boxAspectArb, mirrorArb, fc.integer({ min: 1, max: ZONE_MAX_BANDS }), fc.nat({ max: ZONE_MAX_BANDS - 1 }), (stream, box, mirrored, n, i0) => {
        const i = i0 % n;
        const rect = frameRect(stream, box);
        const [b0, b1] = displayBand(i, n, mirrored);
        const drawn = [rect.x + b0 * rect.w, rect.x + b1 * rect.w];
        // Independent formula for where a raw x is in the box: the frame is placed in the box, and mirroring flips inside the frame.
        const inBox = (x: number): number => rect.x + (mirrored ? 1 - x : x) * rect.w;
        const judged = [inBox(i / n), inBox((i + 1) / n)].sort((a, b) => a - b);
        expect(drawn[0]).toBeCloseTo(judged[0] as number, 9);
        expect(drawn[1]).toBeCloseTo(judged[1] as number, 9);
        expect(rawXToBoxX(i / n, rect, mirrored)).toBeCloseTo(inBox(i / n), 9);
      }),
    );
  });
});

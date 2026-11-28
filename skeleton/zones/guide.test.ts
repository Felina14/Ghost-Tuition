import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ZONE_LABEL_MAX_CHARS, ZONE_MAX_BANDS } from '../constants';
import { describeZones, zoneGuide } from './guide';

// S3, task 17.2: the guide model is checked against a hand-written table, then against the invariants.

const zones3 = { bands: ['Ones', 'Tens', 'Hundreds'], line: { at: 0.5, label: 'Beam' } };
const nearly = (a: readonly number[], b: readonly number[]): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i] as number, 12));

describe('S3: the zone guide model', () => {
  it('matches the hand-written table for three bands, unmirrored and mirrored', () => {
    const plain = zoneGuide(zones3, false);
    nearly(plain.bands[0]!.drawn, [0, 1 / 3]);
    nearly(plain.bands[1]!.drawn, [1 / 3, 2 / 3]);
    nearly(plain.bands[2]!.drawn, [2 / 3, 1]);
    const mirror = zoneGuide(zones3, true);
    nearly(mirror.bands[0]!.drawn, [2 / 3, 1]); // the first band, at the image's left, is drawn at the right
    nearly(mirror.bands[1]!.drawn, [1 / 3, 2 / 3]);
    nearly(mirror.bands[2]!.drawn, [0, 1 / 3]);
    expect(mirror.bands.map((b) => b.label)).toEqual(['Ones', 'Tens', 'Hundreds']);
    nearly(mirror.bands[0]!.raw, [0, 1 / 3]);
    expect(mirror.line).toEqual({ at: 0.5, label: 'Beam' });
  });

  it('matches the table for two bands', () => {
    expect(zoneGuide({ bands: ['a', 'b'] }, true).bands.map((b) => b.drawn)).toEqual([[0.5, 1], [0, 0.5]]);
    expect(zoneGuide({ bands: ['a', 'b'] }, false).line).toBeUndefined();
  });

  const zonesArb = fc.record({
    bands: fc.array(fc.string({ minLength: 1, maxLength: ZONE_LABEL_MAX_CHARS }), { minLength: 2, maxLength: ZONE_MAX_BANDS }),
    line: fc.option(fc.record({ at: fc.double({ min: 0.001, max: 0.999, noNaN: true }), label: fc.string({ minLength: 1 }) }), { nil: undefined }),
  }).map((z) => ({ bands: z.bands, ...(z.line ? { line: z.line } : {}) }));

  it('keeps ranges in 0 to 1, tiles them without gaps or overlap, and keeps label i with raw range i', () => {
    fc.assert(
      fc.property(zonesArb, fc.boolean(), (zones, mirrored) => {
        const g = zoneGuide(zones, mirrored);
        const n = zones.bands.length;
        expect(g.bands).toHaveLength(n);
        g.bands.forEach((b, i) => {
          expect(b.index).toBe(i);
          expect(b.label).toBe(zones.bands[i]);
          expect(b.raw[0]).toBeCloseTo(i / n, 12);
          expect(b.raw[1]).toBeCloseTo((i + 1) / n, 12);
          for (const v of b.drawn) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
          expect(b.drawn[0]).toBeLessThan(b.drawn[1]);
        });
        const sorted = [...g.bands].sort((a, b) => a.drawn[0] - b.drawn[0]);
        expect(sorted[0]!.drawn[0]).toBeCloseTo(0, 12);
        expect(sorted[n - 1]!.drawn[1]).toBeCloseTo(1, 12);
        for (let i = 1; i < n; i++) expect(sorted[i]!.drawn[0]).toBeCloseTo(sorted[i - 1]!.drawn[1], 12);
      }),
    );
  });

  it('mirroring twice gives the original, never changes the raw index, and never moves the line', () => {
    fc.assert(
      fc.property(zonesArb, (zones) => {
        const plain = zoneGuide(zones, false);
        const mirror = zoneGuide(zones, true);
        mirror.bands.forEach((b, i) => {
          expect(b.index).toBe(plain.bands[i]!.index);
          expect(b.raw).toEqual(plain.bands[i]!.raw);
          // The mirror of the mirror: flip the drawn range again.
          nearly([1 - b.drawn[1], 1 - b.drawn[0]], plain.bands[i]!.drawn);
        });
        expect(mirror.line).toEqual(plain.line);
        expect(mirror.line?.at).toBe(zones.line?.at);
      }),
    );
  });

  it('describes the zones in manifest order, with the line', () => {
    expect(describeZones(zones3)).toBe('Zone 1 of 3: Ones. Zone 2 of 3: Tens. Zone 3 of 3: Hundreds. Line: Beam, half way down.');
    expect(describeZones({ bands: ['a', 'b'], line: { at: 0.25, label: 'L' } })).toBe('Zone 1 of 2: a. Zone 2 of 2: b. Line: L, 25 percent down.');
    expect(describeZones({ bands: ['a', 'b'] })).toBe('Zone 1 of 2: a. Zone 2 of 2: b.');
  });
});

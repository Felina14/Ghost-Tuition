// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boxAspectArb, mirrorArb, rawXArb, streamAspectArb, zoneRangeArb } from '../../tests/arbitraries';
import { ZONE_FACE_SAFE_TOP, ZONE_RANGE_MIN_HEIGHT } from '../constants';
import { frameRect, zoneAt, zoneIndexAtRawX } from '../tracker/convention';
import { renderZoneGuide } from './render';

// camera-mirror-fix, task 4.4: the bands cover only the vertical range the manifest gives (P-M9), and nothing of the guide sits over the face (P-M14).

const bandsOf = (el: HTMLElement): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('.bones-zone')];
const num = (css: string): number => parseFloat(css) / 100;

describe('P-M9: the zone range is drawn where it is judged', () => {
  it('each band starts at `from` and is `to - from` tall; no band starts above `from` (whole-box frame)', () => {
    fc.assert(
      fc.property(zoneRangeArb, mirrorArb, ({ from, to }, mirrored) => {
        const g = renderZoneGuide(document, { bands: ['a', 'b', 'c'], from, to }, mirrored);
        for (const band of bandsOf(g.element)) {
          expect(num(band.style.top)).toBeCloseTo(from, 3);
          expect(num(band.style.height)).toBeCloseTo(to - from, 3);
          expect(num(band.style.top)).toBeGreaterThanOrEqual(from - 1e-3);
        }
      }),
    );
  });

  it('inside a letterboxed frame the range is measured in the frame, not the box', () => {
    fc.assert(
      fc.property(zoneRangeArb, streamAspectArb, boxAspectArb, ({ from, to }, stream, box) => {
        const rect = frameRect(stream, box);
        const g = renderZoneGuide(document, { bands: ['a', 'b'], from, to }, true, rect);
        for (const band of bandsOf(g.element)) {
          expect(num(band.style.top)).toBeCloseTo(rect.y + from * rect.h, 3);
          expect(num(band.style.height)).toBeCloseTo((to - from) * rect.h, 3);
        }
      }),
    );
  });

  it('judging uses the same range: no zone outside it, and inside it the zone is the plain horizontal one', () => {
    fc.assert(
      fc.property(zoneRangeArb, rawXArb, fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 2, max: 8 }), ({ from, to }, x, y, n) => {
        const zone = zoneAt(x, y, { bands: n, from, to });
        if (y < from || y > to) expect(zone).toBeNull();
        else expect(zone).toBe(zoneIndexAtRawX(x, n));
      }),
    );
  });

  it('without a range the bands cover the whole height, as before', () => {
    const g = renderZoneGuide(document, { bands: ['a', 'b'] }, true);
    for (const band of bandsOf(g.element)) {
      expect(band.style.top).toBe('0%');
      expect(band.style.height).toBe('100%');
    }
  });
});

describe('P-M14: nothing of the zone guide is over the face', () => {
  it('a range that starts at or below the face-safe line has no band or label above it', () => {
    fc.assert(
      fc.property(fc.double({ min: ZONE_FACE_SAFE_TOP, max: 1 - ZONE_RANGE_MIN_HEIGHT, noNaN: true }), mirrorArb, (from, mirrored) => {
        const g = renderZoneGuide(document, { bands: ['a', 'b', 'c'], from, to: 1 }, mirrored);
        for (const band of bandsOf(g.element)) expect(num(band.style.top)).toBeGreaterThanOrEqual(ZONE_FACE_SAFE_TOP - 1e-3);
      }),
    );
  });

  it('a label never sits above the face-safe line, even when the manifest range starts higher', () => {
    fc.assert(
      fc.property(zoneRangeArb, mirrorArb, ({ from, to }, mirrored) => {
        const g = renderZoneGuide(document, { bands: ['a', 'b', 'c'], from, to }, mirrored);
        for (const band of bandsOf(g.element)) {
          const label = band.querySelector<HTMLElement>('.bones-zone-label') as HTMLElement;
          const labelTop = num(band.style.top) + (label.style.top === '' ? 0 : num(label.style.top)) * num(band.style.height);
          expect(labelTop).toBeGreaterThanOrEqual(ZONE_FACE_SAFE_TOP - 1e-3);
        }
      }),
    );
  });

  it('the abacus range (0.35 to 0.95) keeps the bands below the face-safe line', () => {
    const g = renderZoneGuide(document, { bands: ['Ones', 'Tens', 'Hundreds'], line: { at: 0.5, label: 'Beam' }, from: 0.35, to: 0.95 }, true);
    for (const band of bandsOf(g.element)) expect(num(band.style.top)).toBeGreaterThanOrEqual(ZONE_FACE_SAFE_TOP);
  });
});

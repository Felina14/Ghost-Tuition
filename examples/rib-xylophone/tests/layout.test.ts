// The rib screen's layout: P116. Pure functions, checked at 1280x720 and 360x640 and over any viewport from 320x480 up.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_WORK_MIN_FRACTION, STAGE_WIDE_MIN_PX } from '../../../skeleton/index';
import type { Rect } from '../../../skeleton/index';
import { BAR_COUNT, MIN_HIT_PX, RIB_NARROW_PX } from '../constants';
import { barGeometry, inside, playArea, ribLayout } from '../work/layout';

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The number of rows of bars: bars in one row share a centre line, so a jump of more than 5 px between sorted centres starts a new row. */
const rowCount = (bars: readonly Rect[]): number => {
  const centres = bars.map((b) => b.y + b.h / 2).sort((a, b) => a - b);
  return 1 + centres.slice(1).filter((c, i) => c - (centres[i] as number) > 5).length;
};
const text = fc.oneof(fc.constant(''), fc.constant('Bar 3'), fc.constant('Try bar 3.'), fc.string({ maxLength: 120 }));

describe('P116: the layout', () => {
  it('puts every slot inside any viewport from 320x480 up, with a positive size, and the bubble clear of the bars, the head and the bottom row', () => {
    fc.assert(fc.property(fc.integer({ min: 320, max: 2400 }), fc.integer({ min: 480, max: 1400 }), text, (vw, vh, bubbleText) => {
      const l = ribLayout({ vw, vh, bubbleText });
      const { slots } = l;
      for (const [name, r] of Object.entries(slots)) {
        expect(r.w, `${name} width at ${vw}x${vh}`).toBeGreaterThan(0);
        expect(r.h, `${name} height at ${vw}x${vh}`).toBeGreaterThan(0);
        if (name !== 'tray') expect(inside(r, vw, vh), `${name} at ${vw}x${vh}`).toBe(true);
      }
      expect(inside(slots.tray, vw, vh)).toBe(true);
      expect(overlaps(slots.bubble, slots.work), `bubble over the work at ${vw}x${vh}`).toBe(false);
      expect(overlaps(slots.bubble, slots.teacher)).toBe(false);
      expect(overlaps(slots.action, slots.work)).toBe(false);
      expect(l.workSize).toEqual({ w: slots.work.w, h: slots.work.h });
      expect(Number.isFinite(l.bubbleFontPx) && l.bubbleFontPx > 0).toBe(true);
      expect(typeof l.bubbleFits).toBe('boolean');
    }));
  });

  it('at 1280x720 the head and the board together cover at least 55% of the screen, and every bar is at least 44 by 44 px', () => {
    const l = ribLayout({ vw: 1280, vh: 720, bubbleText: 'Your turn' });
    const area = playArea(l);
    expect((area.w * area.h) / (1280 * 720)).toBeGreaterThanOrEqual(LOOK_WORK_MIN_FRACTION);
    const bars = barGeometry(l.workSize.w, l.workSize.h);
    expect(bars).toHaveLength(BAR_COUNT);
    for (const b of bars) {
      expect(b.w).toBeGreaterThanOrEqual(MIN_HIT_PX);
      expect(b.h).toBeGreaterThanOrEqual(MIN_HIT_PX);
    }
    expect(rowCount(bars)).toBe(1);
    // One row, bar 1 the longest and bar 8 the shortest, left to right, none overlapping.
    for (let i = 1; i < bars.length; i++) {
      expect(bars[i]!.x).toBeGreaterThan(bars[i - 1]!.x + bars[i - 1]!.w - 1);
      expect(bars[i]!.h).toBeLessThan(bars[i - 1]!.h);
    }
    // The head is in the middle, the bubble on its left.
    expect(l.slots.teacher.x + l.slots.teacher.w / 2).toBeCloseTo(640, -1);
    expect(l.slots.bubble.x + l.slots.bubble.w).toBeLessThanOrEqual(l.slots.teacher.x);
  });

  it('at 360x640 the bars are two rows of four, each at least 44 by 44 px, inside the work area', () => {
    const l = ribLayout({ vw: 360, vh: 640, bubbleText: 'Your turn' });
    const { w, h } = l.workSize;
    const bars = barGeometry(w, h);
    expect(rowCount(bars)).toBe(2);
    expect(bars.slice(0, 4).every((b) => Math.abs(b.y + b.h / 2 - (bars[0]!.y + bars[0]!.h / 2)) <= 2)).toBe(true);
    expect(bars[4]!.y).toBeGreaterThan(bars[0]!.y + bars[0]!.h - 1);
    for (const b of bars) {
      expect(b.w).toBeGreaterThanOrEqual(MIN_HIT_PX);
      expect(b.h).toBeGreaterThanOrEqual(MIN_HIT_PX);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(w);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h).toBeLessThanOrEqual(h);
    }
  });

  it('for any work area from 288 px wide up, every bar is at least 44 by 44 px, inside the area and not overlapping another', () => {
    fc.assert(fc.property(fc.integer({ min: 288, max: 1600 }), fc.integer({ min: 220, max: 900 }), (w, h) => {
      const bars = barGeometry(w, h);
      const rows = w < RIB_NARROW_PX ? 2 : 1;
      expect(rowCount(bars)).toBe(rows);
      for (const b of bars) {
        expect(b.w).toBeGreaterThanOrEqual(MIN_HIT_PX);
        expect(b.h).toBeGreaterThanOrEqual(MIN_HIT_PX);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w).toBeLessThanOrEqual(w);
        expect(b.y + b.h).toBeLessThanOrEqual(h);
      }
      bars.forEach((a, i) => bars.forEach((b, j) => i < j && expect(overlaps(a, b), `bars ${i + 1} and ${j + 1} at ${w}x${h}`).toBe(false)));
    }));
  });

  it('never lets Bones\'s head or his bubble cover a bar, so every bar can be tapped, at any size from 320x480 up', () => {
    fc.assert(fc.property(fc.integer({ min: 320, max: 2400 }), fc.integer({ min: 480, max: 1400 }), (vw, vh) => {
      const { slots, workSize } = ribLayout({ vw, vh, bubbleText: 'Your turn' });
      const abs = barGeometry(workSize.w, workSize.h).map((b) => ({ x: b.x + slots.work.x, y: b.y + slots.work.y, w: b.w, h: b.h }));
      for (const [i, b] of abs.entries()) {
        expect(overlaps(b, slots.teacher), `bar ${i + 1} under the head at ${vw}x${vh}`).toBe(false);
        expect(overlaps(b, slots.bubble), `bar ${i + 1} under the bubble at ${vw}x${vh}`).toBe(false);
        expect(overlaps(b, slots.action), `bar ${i + 1} under the bottom row at ${vw}x${vh}`).toBe(false);
      }
    }));
  });

  it('is total: a zero or negative size gives bars with a positive size', () => {
    for (const [w, h] of [[0, 0], [-5, 10], [1, 1]] as const) for (const b of barGeometry(w, h)) expect(b.w > 0 && b.h > 0).toBe(true);
    expect(STAGE_WIDE_MIN_PX).toBeGreaterThan(RIB_NARROW_PX);
  });
});

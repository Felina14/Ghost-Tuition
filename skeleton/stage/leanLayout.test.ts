import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LEAN_BUBBLE_MIN_PX, LEAN_WORK_MIN_PX, STAGE_WIDE_MIN_PX } from '../constants';
import { leanLayout, type LeanLayout } from './leanLayout';
import type { Rect } from './rect';

/** A common laptop screen and a common phone screen (task 2.2). The property tests cover the range around them. */
const CANONICAL = [
  { name: 'laptop 1280x720', vw: 1280, vh: 720 },
  { name: 'phone 390x844', vw: 390, vh: 844 },
] as const;

/** Independent reference: rectangles overlap unless one lies wholly to one side of the other. */
function overlap(a: Rect, b: Rect): boolean {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}
const EPS = 1e-6;
function inside(v: { vw: number; vh: number }, r: Rect): boolean {
  return r.x >= -EPS && r.y >= -EPS && r.x + r.w <= v.vw + EPS && r.y + r.h <= v.vh + EPS;
}
const area = (r: Rect): number => r.w * r.h;

/** The slots in flow. The tray is an overlay and is left out of disjointness checks. */
function slots(l: LeanLayout): Rect[] {
  return [l.bar, l.work, l.teacher, l.bubble, l.action, ...(l.camera ? [l.camera] : [])];
}

describe('leanLayout at the canonical viewports (P6)', () => {
  for (const v of CANONICAL) {
    for (const airOn of [false, true]) {
      it(`fits ${v.name} with air ${airOn ? 'on' : 'off'}`, () => {
        const l = leanLayout({ vw: v.vw, vh: v.vh, airOn });
        for (const r of [...slots(l), l.tray]) expect(inside(v, r)).toBe(true);
        expect(l.contentHeight).toBeLessThanOrEqual(v.vh);
        const biggest = Math.max(...slots(l).map(area));
        expect(area(l.work)).toBe(biggest);
        expect(inside(v, l.work)).toBe(true);
        if (v.vw >= 900) expect(l.bubble.h).toBeGreaterThanOrEqual(LEAN_BUBBLE_MIN_PX);
      });
    }
  }
});

const viewport = fc.record({ vw: fc.integer({ min: 320, max: 1920 }), vh: fc.integer({ min: 480, max: 1080 }), airOn: fc.boolean() });

describe('leanLayout over random viewports (P7, P8, P9)', () => {
  it('has positive, disjoint slots inside the viewport, and the tray never covers the work', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        const l = leanLayout(v);
        const all = slots(l);
        for (const r of [...all, l.tray]) {
          expect(r.w).toBeGreaterThan(0);
          expect(r.h).toBeGreaterThan(0);
          expect(inside(v, r)).toBe(true);
        }
        for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) expect(overlap(all[a]!, all[b]!)).toBe(false);
        expect(overlap(l.tray, l.work)).toBe(false);
        expect(l.contentHeight).toBeLessThanOrEqual(v.vh);
      }),
    );
  });

  it('keeps the work at least LEAN_WORK_MIN_PX on each side', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        const l = leanLayout(v);
        expect(l.work.w).toBeGreaterThanOrEqual(LEAN_WORK_MIN_PX);
        expect(l.work.h).toBeGreaterThanOrEqual(LEAN_WORK_MIN_PX);
      }),
    );
  });

  it('puts Bones and the bubble beside the work at 900 and up, and below it under 900', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        const l = leanLayout(v);
        expect(l.wide).toBe(v.vw >= 900);
        expect(STAGE_WIDE_MIN_PX).toBe(900);
        for (const r of [l.teacher, l.bubble]) {
          if (v.vw >= 900) expect(r.x).toBeGreaterThanOrEqual(l.work.x + l.work.w - EPS);
          else expect(r.y).toBeGreaterThanOrEqual(l.work.y + l.work.h - EPS);
        }
      }),
    );
  });

  it('has the corner camera only in air mode, at most a quarter of the viewport, clear of the work', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        const l = leanLayout(v);
        if (!v.airOn) {
          expect(l.camera).toBeNull();
          return;
        }
        expect(l.camera).not.toBeNull();
        const c = l.camera as Rect;
        expect(c.w).toBeLessThanOrEqual(0.25 * v.vw + EPS);
        expect(c.h).toBeLessThanOrEqual(0.25 * v.vh + EPS);
        expect(overlap(c, l.work)).toBe(false);
      }),
    );
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        expect(leanLayout(v)).toEqual(leanLayout({ ...v }));
      }),
    );
  });

  it('stays total below the tested range, with positive sizes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 400 }), fc.integer({ min: 1, max: 400 }), fc.boolean(), (vw, vh, airOn) => {
        const l = leanLayout({ vw, vh, airOn });
        for (const r of [l.work, l.teacher, l.bubble, l.action, l.tray]) {
          expect(Number.isFinite(r.x + r.y + r.w + r.h)).toBe(true);
          expect(r.w).toBeGreaterThan(0);
          expect(r.h).toBeGreaterThan(0);
        }
      }),
    );
  });
});

describe('feedback, bubble and ask control stay in view (P6, finding 2, Req 3.12, 9.9)', () => {
  for (const v of CANONICAL) {
    for (const airOn of [false, true]) {
      it(`has them inside ${v.name} with air ${airOn ? 'on' : 'off'}, clear of the work, ${v.vw >= 900 ? 'beside' : 'below'} it`, () => {
        const l = leanLayout({ vw: v.vw, vh: v.vh, airOn });
        for (const r of [l.bubble, l.feedback, l.ask]) {
          expect(inside(v, r)).toBe(true);
          expect(overlap(r, l.work)).toBe(false);
          if (v.vw >= 900) expect(r.x).toBeGreaterThanOrEqual(l.work.x + l.work.w - EPS);
          else expect(r.y).toBeGreaterThanOrEqual(l.work.y + l.work.h - EPS);
        }
        expect(l.feedback.y).toBeGreaterThanOrEqual(l.bubble.y - EPS);
        expect(l.feedback.y + l.feedback.h).toBeLessThanOrEqual(l.bubble.y + l.bubble.h + EPS);
        expect(l.ask.y).toBeGreaterThanOrEqual(l.feedback.y - EPS);
        expect(l.ask.y + l.ask.h).toBeLessThanOrEqual(l.feedback.y + l.feedback.h + EPS);
        expect(l.ask.h).toBeGreaterThanOrEqual(44 - EPS);
        if (v.vw >= 900) expect(l.bubble.h).toBeGreaterThanOrEqual(LEAN_BUBBLE_MIN_PX);
      });
    }
  }

  it('holds for every viewport from 320x480 to 1920x1080', () => {
    fc.assert(
      fc.property(viewport, (v) => {
        const l = leanLayout(v);
        for (const r of [l.bubble, l.feedback, l.ask]) {
          expect(inside(v, r)).toBe(true);
          expect(overlap(r, l.work)).toBe(false);
          expect(overlap(r, l.action)).toBe(false);
          if (l.camera) expect(overlap(r, l.camera)).toBe(false);
          if (v.vw >= 900) expect(r.x).toBeGreaterThanOrEqual(l.work.x + l.work.w - EPS);
          else expect(r.y).toBeGreaterThanOrEqual(l.work.y + l.work.h - EPS);
        }
        expect(l.ask.h).toBeGreaterThanOrEqual(44 - EPS);
      }),
    );
  });
});

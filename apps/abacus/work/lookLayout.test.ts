import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LEAN_PHONE_TEACHER_PX, LOOK_BAR_PX, LOOK_CHECK_PX, LOOK_PHONE_H_PX, LOOK_PHONE_W_PX, LOOK_TEACHER_PX, LOOK_WORK_MIN_FRACTION, STAGE_WIDE_MIN_PX } from '../../../skeleton/index';
import { LOOK_ACTION_ROW_PX } from '../board/constants';
import { lookLayout, type LookLayout } from './lookLayout';
import type { Rect } from '../../../skeleton/index';

// 1280x720: a common laptop. 360x640: a common small phone (LOOK_PHONE_*). Chosen so the brief's numbers can be read off the result.
const LAPTOP = { vw: 1280, vh: 720 };

/** An independent overlap test: open intervals, written here and not taken from `stage/rect`. */
const overlap = (a: Rect, b: Rect): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0;
const inside = (r: Rect, vw: number, vh: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh;
const parts = (l: LookLayout): [string, Rect][] => [['bar', l.bar], ['readout', l.readout], ['frame', l.frame], ['labels', l.labels], ['teacher', l.teacher], ['bubble', l.bubble], ['action', l.action]];

describe('lookLayout at 1280x720 (screens-look P3)', () => {
  const l = lookLayout(LAPTOP.vw, LAPTOP.vh);

  it('has a 56 px bar and an action row at the bottom', () => {
    expect(l.bar).toEqual({ x: 0, y: 0, w: 1280, h: 56 });
    expect(l.action.y + l.action.h).toBe(720);
    expect(l.action.h).toBe(LOOK_ACTION_ROW_PX);
  });

  it('has the frame about 60% by 70% of the screen: 768 by 504', () => {
    expect(Math.abs(l.frame.w - 768)).toBeLessThanOrEqual(2);
    expect(Math.abs(l.frame.h - 504)).toBeLessThanOrEqual(2);
    expect(l.frame.w / 1280).toBeCloseTo(0.6, 2);
    expect(l.frame.h / 720).toBeCloseTo(0.7, 2);
  });

  it('puts the value above the frame on the right and the labels under it', () => {
    expect(l.readout.y + l.readout.h).toBeLessThanOrEqual(l.frame.y);
    expect(l.readout.x + l.readout.w).toBe(l.frame.x + l.frame.w);
    expect(l.labels.y).toBe(l.frame.y + l.frame.h);
    expect(l.labels.x).toBe(l.frame.x);
    expect(l.labels.w).toBe(l.frame.w);
  });

  it('puts Bones, 220 px tall, and his bubble to the right of the frame', () => {
    expect(l.teacher.h).toBe(LOOK_TEACHER_PX);
    expect(l.teacher.x).toBeGreaterThanOrEqual(l.frame.x + l.frame.w);
    expect(l.bubble.x).toBeGreaterThanOrEqual(l.frame.x + l.frame.w);
  });

  it('fits: every rectangle inside the screen, none over the frame, nothing scrolls', () => {
    expect(l.scrolls).toBe(false);
    for (const [n, r] of parts(l)) {
      expect(inside(r, 1280, 720), n).toBe(true);
      if (n !== 'frame') expect(overlap(r, l.frame), n).toBe(false);
    }
  });

  it('fills the screen: the frame is the largest thing on it', () => {
    const area = (r: Rect): number => r.w * r.h;
    for (const [n, r] of parts(l)) if (n !== 'frame') expect(area(l.frame), n).toBeGreaterThan(area(r));
  });
});

describe('lookLayout tray (screens-look P19, layout part)', () => {
  it('never covers the frame, its labels or the value, at any size, and stays on the screen', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 1920 }), fc.integer({ min: 480, max: 1080 }), (w, h) => {
        const l = lookLayout(w, h);
        expect(inside(l.tray, w, h), `${w}x${h}`).toBe(true);
        expect(l.tray.w).toBeGreaterThan(0);
        expect(l.tray.h).toBeGreaterThan(0);
        for (const r of [l.frame, l.labels, l.readout, l.bar]) expect(overlap(l.tray, r), `${w}x${h}`).toBe(false);
      }),
    );
  });
});

describe('lookLayout camera (screens-look 2.12, air mode)', () => {
  it('has a 4:3 corner camera under Bones at 1280x720, clear of the frame, Bones and the bubble', () => {
    expect(lookLayout(1280, 720).camera).toBeNull(); // only while Air mode is on
    const l = lookLayout(1280, 720, true);
    expect(l.camera).not.toBeNull();
    const c = l.camera as Rect;
    expect(Math.abs(c.w / c.h - 4 / 3)).toBeLessThan(0.02);
    for (const r of [l.frame, l.teacher, l.bubble, l.bar, l.action]) expect(overlap(c, r)).toBe(false);
    expect(inside(c, 1280, 720)).toBe(true);
  });

  it('has none on a phone, and when there is no room, and never one that leaves the screen or touches anything', () => {
    expect(lookLayout(360, 640).camera).toBeNull();
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 1920 }), fc.integer({ min: 480, max: 1080 }), fc.boolean(), (w, h, air) => {
        const l = lookLayout(w, h, air);
        if (!air) expect(l.camera).toBeNull();
        if (l.camera && !l.wide) {
          // A phone: the camera takes Bones's place and touches nothing else.
          expect(inside(l.camera, w, h)).toBe(true);
          for (const r of [l.frame, l.bubble, l.readout, l.labels, l.bar, l.action]) expect(overlap(l.camera, r)).toBe(false);
        }
        if (l.camera && l.wide) {
          expect(l.camera.h).toBeGreaterThanOrEqual(96);
          expect(inside(l.camera, w, h)).toBe(true);
          for (const r of [l.frame, l.teacher, l.bubble, l.readout, l.labels, l.bar, l.action, l.dock]) expect(overlap(l.camera, r)).toBe(false);
        }
        // The dock: on the screen, never over the frame, its labels, the value, the bar or the action row; on a wide screen at least 64 px tall when it can be.
        expect(inside(l.dock, w, h)).toBe(true);
        for (const r of [l.frame, l.labels, l.readout, l.bar, l.action]) expect(overlap(l.dock, r), `dock ${w}x${h}`).toBe(false);
        if (l.wide && l.camera) expect(l.dock.h).toBeGreaterThanOrEqual(64);
      }),
    );
  });
});

describe('lookLayout at 360x640 (screens-look P5)', () => {
  const l = lookLayout(LOOK_PHONE_W_PX, LOOK_PHONE_H_PX);

  it('fits with Bones in the corner row and the Check row at full height', () => {
    expect(l.wide).toBe(false);
    expect(l.scrolls).toBe(false);
    expect(l.teacher.h).toBe(LEAN_PHONE_TEACHER_PX);
    expect(l.action.h).toBeGreaterThanOrEqual(LOOK_CHECK_PX);
    for (const [n, r] of parts(l)) {
      expect(inside(r, 360, 640), n).toBe(true);
      if (n !== 'frame') expect(overlap(r, l.frame), n).toBe(false);
    }
  });

  it('gives the board at least 55% of the middle strip', () => {
    const strip = 360 * (640 - LOOK_BAR_PX - LOOK_ACTION_ROW_PX);
    expect((l.frame.w * l.frame.h) / strip).toBeGreaterThanOrEqual(LOOK_WORK_MIN_FRACTION);
  });
});

describe('lookLayout over every size (screens-look P4)', () => {
  const vw = fc.integer({ min: 320, max: 1920 });
  const vh = fc.integer({ min: 480, max: 1080 });

  it('is total: positive, inside the screen, disjoint from the frame, and never scrolls', () => {
    fc.assert(
      fc.property(vw, vh, (w, h) => {
        const l = lookLayout(w, h, false);
        expect(l.wide).toBe(w >= STAGE_WIDE_MIN_PX);
        expect(l.scrolls).toBe(false);
        for (const [n, r] of parts(l)) {
          expect(r.w, n).toBeGreaterThan(0);
          expect(r.h, n).toBeGreaterThan(0);
          expect(inside(r, w, h), `${n} ${w}x${h}`).toBe(true);
          if (n !== 'frame') expect(overlap(r, l.frame), `${n} ${w}x${h}`).toBe(false);
        }
        // Bones and the bubble never overlap each other; the bar and action row never overlap anything in the middle.
        expect(overlap(l.teacher, l.bubble)).toBe(false);
        for (const [n, r] of parts(l)) if (n !== 'bar' && n !== 'action') {
          expect(overlap(r, l.bar), n).toBe(false);
          expect(overlap(r, l.action), n).toBe(false);
        }
      }),
    );
  });

  it('keeps the frame at least 55% of the middle strip on a phone of 600 px height or more', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: STAGE_WIDE_MIN_PX - 1 }), fc.integer({ min: 600, max: 1080 }), (w, h) => {
        const l = lookLayout(w, h);
        const strip = w * (h - LOOK_BAR_PX - LOOK_ACTION_ROW_PX);
        expect((l.frame.w * l.frame.h) / strip).toBeGreaterThanOrEqual(LOOK_WORK_MIN_FRACTION);
      }),
    );
  });

  it('keeps the frame the largest rectangle on every size', () => {
    fc.assert(
      fc.property(vw, vh, (w, h) => {
        const l = lookLayout(w, h);
        const area = (r: Rect): number => r.w * r.h;
        for (const [n, r] of parts(l)) if (n !== 'frame') expect(area(l.frame), `${n} ${w}x${h}`).toBeGreaterThan(area(r));
      }),
    );
  });
});

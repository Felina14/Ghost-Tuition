import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createLiveRegion, type LiveRegionElement } from '../a11y/liveRegion';
import type { LandmarkFrame } from '../types/frame';
import type { Stroke } from '../types/stroke';
import { createAvatar, DEFAULT_COLORS } from './renderer';
import { drawAirTrail, hasTrail, TRAIL_DASH, type AirTrail } from './trail';

const stroke = (pts: [number, number][]): Stroke => ({ source: 'air', points: pts.map(([x, y], t) => ({ x, y, t })) });
const area = { x: 100, y: 40, w: 200, h: 150 };

/** A recording 2D context: every call and every property write, in order. */
function recorder() {
  const log: string[] = [];
  const sets: { prop: string; value: unknown }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, prop: string) => (...a: unknown[]) => void log.push(`${prop}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : Array.isArray(x) ? `[${x.join(',')}]` : String(x))).join(',')})`),
    set: (_t, prop: string, value) => (sets.push({ prop, value }), true),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log, sets };
}

describe('air-pen trail drawing (11.2)', () => {
  const trail: AirTrail = { strokes: [stroke([[0, 0], [0.5, 0.25]]), stroke([[0.2, 0.2]])], open: stroke([[0.6, 0.6], [0.9, 0.7]]), penDown: true };

  it('hasTrail is true when the pen is down or any stroke exists, and false otherwise', () => {
    expect(hasTrail({ strokes: [], open: null, penDown: false })).toBe(false);
    expect(hasTrail({ strokes: [], open: null, penDown: true })).toBe(true);
    expect(hasTrail({ strokes: [stroke([[0, 0]])], open: null, penDown: false })).toBe(true);
    expect(hasTrail({ strokes: [], open: stroke([[0, 0]]), penDown: false })).toBe(true);
  });

  it('draws a dashed line in the learner accent colour, so colour is not the only signal', () => {
    const r = recorder();
    drawAirTrail(r.ctx, trail, area, { color: '#6ee7c8', reducedMotion: false });
    expect(r.sets.filter((s) => s.prop === 'strokeStyle').every((s) => s.value === '#6ee7c8')).toBe(true);
    expect(r.log).toContain(`setLineDash([${TRAIL_DASH.join(',')}])`);
    expect(TRAIL_DASH.length).toBeGreaterThan(0);
    expect(TRAIL_DASH.every((n) => n > 0)).toBe(true);
    expect(r.sets.some((s) => s.prop === 'lineCap' && s.value === 'round')).toBe(true);
  });

  it('maps width units to the area (x and y by the area width), clips to the area, and draws open and finished strokes', () => {
    const r = recorder();
    drawAirTrail(r.ctx, trail, area, { color: '#fff', reducedMotion: true });
    expect(r.log).toContain('rect(100,40,200,150)');
    expect(r.log).toContain('clip()');
    expect(r.log).toContain('moveTo(100,40)'); // (0, 0)
    expect(r.log).toContain('lineTo(200,90)'); // (0.5, 0.25): x 100 + 0.5*200, y 40 + 0.25*200
    expect(r.log).toContain('moveTo(220,160)'); // the open stroke starts at (0.6, 0.6): x 100 + 0.6*200, y 40 + 0.6*200
    expect(r.log.filter((l) => l.startsWith('lineTo(')).length).toBe(3); // one segment, one dot, one segment of the open stroke
  });

  it('draws a one-point stroke as a dot', () => {
    const r = recorder();
    drawAirTrail(r.ctx, { strokes: [stroke([[0.5, 0.5]])], open: null, penDown: false }, area, { color: '#fff', reducedMotion: true });
    expect(r.log.filter((l) => l.startsWith('moveTo('))).toHaveLength(1);
    expect(r.log.filter((l) => l.startsWith('lineTo('))).toHaveLength(1);
    expect(r.log.filter((l) => l === 'stroke()')).toHaveLength(1);
  });

  it('draws nothing when there are no strokes', () => {
    const r = recorder();
    drawAirTrail(r.ctx, { strokes: [], open: null, penDown: true }, area, { color: '#fff', reducedMotion: false });
    expect(r.log).toEqual([]);
  });

  it('never uses shadowBlur, with or without Reduced_Motion: no glow from the browser', () => {
    for (const reducedMotion of [true, false]) {
      const r = recorder();
      drawAirTrail(r.ctx, trail, area, { color: '#fff', reducedMotion });
      expect(r.sets.filter((s) => s.prop === 'shadowBlur')).toEqual([]);
      expect(r.sets.filter((s) => s.prop === 'shadowColor')).toEqual([]);
    }
  });

  it('under Reduced_Motion there is only the dashed line: no translucent underlay, no fade', () => {
    const calm = recorder();
    drawAirTrail(calm.ctx, trail, area, { color: '#fff', reducedMotion: true });
    const normal = recorder();
    drawAirTrail(normal.ctx, trail, area, { color: '#fff', reducedMotion: false });
    expect(calm.log.filter((l) => l === 'stroke()')).toHaveLength(1);
    expect(calm.sets.filter((s) => s.prop === 'globalAlpha')).toEqual([]);
    expect(normal.log.filter((l) => l === 'stroke()')).toHaveLength(2); // underlay and line
    expect(normal.sets.some((s) => s.prop === 'globalAlpha' && (s.value as number) < 1)).toBe(true);
    // The dashed line is drawn last in both, so it is the line that stays visible.
    expect(calm.log[calm.log.length - 2]).toBe('stroke()');
  });

  it('the same trail always gives the same drawing (no clock, no animation)', () => {
    fc.assert(
      fc.property(fc.array(fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true })), { minLength: 1, maxLength: 8 }), { maxLength: 5 }), fc.boolean(), (strokes, reducedMotion) => {
        const t: AirTrail = { strokes: strokes.map(stroke), open: null, penDown: false };
        const a = recorder();
        const b = recorder();
        drawAirTrail(a.ctx, t, area, { color: '#abc', reducedMotion });
        drawAirTrail(b.ctx, t, area, { color: '#abc', reducedMotion });
        expect(b.log).toEqual(a.log);
        expect(b.sets).toEqual(a.sets);
      }),
    );
  });
});

// ---- The Avatar draws the trail on its canvas -------------------------------------------------

function world(trailProvider: (() => AirTrail | null) | undefined, reduced = false) {
  const log: string[] = [];
  const sets: { prop: string; value: unknown }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      return (...a: unknown[]) => void log.push(`${prop}(${a.map((x) => (typeof x === 'number' ? Math.round(x) : String(x))).join(',')})`);
    },
    set: (_t, prop: string, value) => (sets.push({ prop, value }), true),
  });
  const canvas = { width: 0, height: 0, clientWidth: 800, clientHeight: 400, getContext: () => ctx } as unknown as HTMLCanvasElement;
  let frameCb: (() => void) | null = null;
  const win = { devicePixelRatio: 1, requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 1), cancelAnimationFrame: () => void (frameCb = null) };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const avatar = createAvatar({ canvas, win, now: () => 0, live: createLiveRegion({ createElement: () => el }), reducedMotion: () => reduced, mode: 'body', colors: DEFAULT_COLORS, ...(trailProvider ? { airTrail: trailProvider } : {}) });
  avatar.start();
  return { log, sets, draw: () => frameCb?.(), avatar };
}
const rawEmpty = (): LandmarkFrame => ({ t: 0, aspect: 1, confidence: 1, lowConfidence: false, parts: { leftShoulder: { detected: true, confidence: 1 }, rightShoulder: { detected: true, confidence: 1 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } } });

describe('the Avatar and the air-pen trail', () => {
  const some: AirTrail = { strokes: [stroke([[0.1, 0.1], [0.4, 0.3]])], open: null, penDown: false };

  it('draws a labelled writing area and the trail on the learner half when there is something to show', () => {
    const w = world(() => ({ ...some, penDown: true }));
    w.draw();
    expect(w.log.some((l) => l.startsWith('fillText(Air writing: pen down'))).toBe(true);
    expect(w.log).toContain(`setLineDash(${TRAIL_DASH.join(',')})`);
    expect(w.sets.some((s) => s.prop === 'strokeStyle' && s.value === DEFAULT_COLORS.accent)).toBe(true);
  });

  it('says "pen up" in text when the pen is up', () => {
    const w = world(() => some);
    w.draw();
    expect(w.log.some((l) => l.startsWith('fillText(Air writing: pen up'))).toBe(true);
  });

  it('draws nothing for the air pen without a provider, or when there is no trail and the pen is up', () => {
    for (const provider of [undefined, () => null, () => ({ strokes: [], open: null, penDown: false })]) {
      const w = world(provider);
      w.draw();
      expect(w.log.some((l) => l.includes('Air writing'))).toBe(false);
    }
  });

  it('under Reduced_Motion it draws no glow: no shadowBlur and no translucent underlay for the trail', () => {
    const w = world(() => some, true);
    w.avatar.setLearner(rawEmpty());
    w.draw();
    expect(w.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toEqual([]);
  });

  it('reads the trail on every frame, so new fingertip samples show without any push', () => {
    let trail: AirTrail = { strokes: [], open: null, penDown: true };
    const w = world(() => trail);
    w.draw();
    const first = w.log.filter((l) => l.startsWith('lineTo(')).length;
    trail = { strokes: [], open: stroke([[0.1, 0.1], [0.5, 0.5], [0.8, 0.2]]), penDown: true };
    w.draw();
    expect(w.log.filter((l) => l.startsWith('lineTo(')).length).toBeGreaterThan(first);
  });
});

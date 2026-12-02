import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME_LAYER_COUNT, HOME_LAYER_DEPTHS, HOME_PARALLAX_MAX_PX } from '../constants';
import { applyParallax, easeOffsets, layerOffsets } from './layers';
import { parallaxOffset } from './parallax';

/** The brief's cap, written here as a literal: the test must not read the constant it checks. */
const CAP = 24;
const viewport = { w: 1280, h: 720 };
/** Any number a pointer or a bad event could carry, including values far outside the window and non-finite ones. */
const anyNumber = fc.oneof(fc.double({ noNaN: false, min: -1e9, max: 1e9 }), fc.constantFrom(NaN, Infinity, -Infinity, -0, 0));
const anyPointer = fc.record({ x: anyNumber, y: anyNumber });
const anyDepth = fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(...HOME_LAYER_DEPTHS));

describe('parallax (P1, P2)', () => {
  it('has the brief cap and five increasing layer depths (P3 constants part)', () => {
    expect(HOME_PARALLAX_MAX_PX).toBe(CAP);
    expect(HOME_LAYER_COUNT).toBe(5);
    expect(HOME_LAYER_DEPTHS).toHaveLength(5);
    HOME_LAYER_DEPTHS.forEach((d, i) => {
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(1);
      if (i > 0) expect(d).toBeGreaterThan(HOME_LAYER_DEPTHS[i - 1] as number);
    });
  });

  it('P1: no layer ever shifts more than 24 px on either axis, for any pointer, depth and viewport', () => {
    fc.assert(
      fc.property(anyPointer, anyDepth, fc.record({ w: anyNumber, h: anyNumber }), (pointer, depth, vp) => {
        const o = parallaxOffset(pointer, vp, depth);
        expect(Number.isFinite(o.x) && Number.isFinite(o.y)).toBe(true);
        expect(Math.abs(o.x)).toBeLessThanOrEqual(CAP);
        expect(Math.abs(o.y)).toBeLessThanOrEqual(CAP);
      }),
    );
  });

  it('P1: the offsets of all five layers are each within 24 px, and the largest equals the cap only at the window edge', () => {
    fc.assert(
      fc.property(anyPointer, (pointer) => {
        const offsets = layerOffsets(pointer, viewport, true);
        expect(offsets).toHaveLength(5);
        for (const o of offsets) {
          expect(Math.abs(o.x)).toBeLessThanOrEqual(CAP);
          expect(Math.abs(o.y)).toBeLessThanOrEqual(CAP);
        }
      }),
    );
    // Far outside the window the nearest layer sits exactly on the cap (clamped, not extrapolated).
    expect(layerOffsets({ x: 1e9, y: -1e9 }, viewport, true)[4]).toEqual({ x: -CAP, y: CAP });
  });

  it('P2: moves opposite the pointer, nearer layers at least as far, and is 0 at the centre', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1280, noNaN: true }), fc.double({ min: 0, max: 720, noNaN: true }), (x, y) => {
        const offsets = layerOffsets({ x, y }, viewport, true);
        // Independent reference: the sign of -(pointer - centre).
        offsets.forEach((o) => {
          if (x > 640) expect(o.x).toBeLessThanOrEqual(0);
          if (x < 640) expect(o.x).toBeGreaterThanOrEqual(0);
          if (y > 360) expect(o.y).toBeLessThanOrEqual(0);
          if (y < 360) expect(o.y).toBeGreaterThanOrEqual(0);
        });
        for (let i = 1; i < offsets.length; i += 1) {
          expect(Math.abs((offsets[i] as { x: number }).x)).toBeGreaterThanOrEqual(Math.abs((offsets[i - 1] as { x: number }).x) - 1e-9);
          expect(Math.abs((offsets[i] as { y: number }).y)).toBeGreaterThanOrEqual(Math.abs((offsets[i - 1] as { y: number }).y) - 1e-9);
        }
      }),
    );
    layerOffsets({ x: 640, y: 360 }, viewport, true).forEach((o) => expect(o).toEqual({ x: 0, y: 0 }));
  });

  it('gives all zeros when motion is not allowed or there is no pointer', () => {
    fc.assert(
      fc.property(anyPointer, (pointer) => {
        layerOffsets(pointer, viewport, false).forEach((o) => expect(o).toEqual({ x: 0, y: 0 }));
      }),
    );
    layerOffsets(null, viewport, true).forEach((o) => expect(o).toEqual({ x: 0, y: 0 }));
  });

  it('applyParallax writes only transform on each layer', () => {
    const layers = Array.from({ length: 5 }, () => ({ style: { transform: '' } }));
    applyParallax(layers, layerOffsets({ x: 0, y: 0 }, viewport, true));
    layers.forEach((l) => expect(l.style.transform).toMatch(/^translate3d\(-?[\d.]+px, -?[\d.]+px, 0\)$/));
    applyParallax(layers, layerOffsets({ x: 0, y: 0 }, viewport, false));
    layers.forEach((l) => expect(l.style.transform).toBe('translate3d(0px, 0px, 0)'));
  });

  it('easing stays within the cap and between the current and the target offsets', () => {
    const offsets = fc.array(fc.record({ x: fc.double({ min: -CAP, max: CAP, noNaN: true }), y: fc.double({ min: -CAP, max: CAP, noNaN: true }) }), { minLength: 5, maxLength: 5 });
    fc.assert(
      fc.property(offsets, offsets, fc.oneof(fc.double({ min: -50, max: 5000, noNaN: true }), fc.constantFrom(NaN, Infinity)), (cur, target, dt) => {
        const next = easeOffsets(cur, target, dt);
        next.forEach((o, i) => {
          const c = cur[i] as { x: number; y: number };
          const t = target[i] as { x: number; y: number };
          expect(Math.abs(o.x)).toBeLessThanOrEqual(CAP + 1e-9);
          expect(Math.abs(o.y)).toBeLessThanOrEqual(CAP + 1e-9);
          expect(o.x).toBeGreaterThanOrEqual(Math.min(c.x, t.x) - 1e-9);
          expect(o.x).toBeLessThanOrEqual(Math.max(c.x, t.x) + 1e-9);
        });
      }),
    );
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMotionStore } from '../ambient/motion';
import { buildHomeModel, renderHome, type HomeView } from './home';
import { discoverRegistry } from './discovery';

/** The brief's cap, as a literal. */
const CAP = 24;

/** A frame host whose frames the test runs by hand, and a clock it moves by hand. */
function rig(reduced: boolean) {
  let now = 1000;
  vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  const callbacks = new Map<number, (t: number) => void>();
  let next = 1;
  const frames = {
    requestAnimationFrame: (cb: (t: number) => void) => {
      callbacks.set(next, cb);
      return next++;
    },
    cancelAnimationFrame: (id: number) => void callbacks.delete(id),
  };
  const motion = createMotionStore({ reduced });
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const view: HomeView = renderHome(document, root, buildHomeModel(discoverRegistry(), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { motion, frames, reducedMotion: reduced });
  const step = (ms: number, times = 1): void => {
    for (let i = 0; i < times; i += 1) {
      now += ms;
      const pending = [...callbacks.entries()];
      callbacks.clear();
      pending.forEach(([, cb]) => cb(now));
    }
  };
  const layers = [...root.querySelectorAll<SVGElement>('.bones-home-layer')];
  const shifts = (): number[][] =>
    layers.map((l) => {
      const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(l.style.transform);
      return m ? [Number(m[1]), Number(m[2])] : [0, 0];
    });
  return { root, view, motion, step, layers, shifts, pending: () => callbacks.size };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Home scene mount and parallax (task 2.3; P1, P3, P31 scene part)', () => {
  it('mounts the five-layer scene behind the Hub, and not the old one-piece scene or the small schoolhouse box', () => {
    const r = rig(false);
    expect(r.layers).toHaveLength(5);
    expect(r.root.querySelector('.bones-home-scene')?.nextElementSibling?.classList.contains('bones-hub')).toBe(true);
    expect(r.root.querySelector('.bones-hub-school, svg.bones-scene')).toBeNull();
    r.view.destroy();
  });

  it('shifts the layers with the pointer, nearer layers farther, and never by more than 24 px', () => {
    const r = rig(false);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 0, clientY: 0 }));
    r.step(16, 80);
    const s = r.shifts();
    expect(s).toHaveLength(5);
    for (const [x, y] of s) {
      expect(Math.abs(x as number)).toBeLessThanOrEqual(CAP);
      expect(Math.abs(y as number)).toBeLessThanOrEqual(CAP);
    }
    // Pointer at the top-left: the layers move right and down (opposite the pointer), the nearest the most.
    expect((s[4] as number[])[0]).toBeGreaterThan((s[0] as number[])[0] as number);
    expect((s[4] as number[])[0]).toBeGreaterThan(CAP - 1);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 99999, clientY: 99999 }));
    r.step(16, 120);
    for (const [x, y] of r.shifts()) {
      expect(Math.abs(x as number)).toBeLessThanOrEqual(CAP);
      expect(Math.abs(y as number)).toBeLessThanOrEqual(CAP);
    }
    r.view.destroy();
  });

  it('with Motion off all layers go back to zero at once and no frame is scheduled', () => {
    const r = rig(false);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 0, clientY: 0 }));
    r.step(16, 40);
    expect(r.shifts().some(([x]) => (x as number) !== 0)).toBe(true);
    r.motion.setUser(false);
    expect(r.shifts().every(([x, y]) => x === 0 && y === 0)).toBe(true);
    expect(r.pending()).toBe(0);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
    r.step(16, 10);
    expect(r.shifts().every(([x, y]) => x === 0 && y === 0)).toBe(true);
    r.view.destroy();
  });

  it('with reduced motion the layers never move', () => {
    const r = rig(true);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 0, clientY: 0 }));
    r.step(16, 20);
    expect(r.shifts().every(([x, y]) => x === 0 && y === 0)).toBe(true);
    expect(r.pending()).toBe(0);
    r.view.destroy();
  });

  it('destroy stops the loop', () => {
    const r = rig(false);
    r.view.destroy();
    expect(r.pending()).toBe(0);
  });
});

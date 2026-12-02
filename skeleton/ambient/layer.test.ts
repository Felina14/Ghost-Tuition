// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { AMBIENT_FRAME_MS, AMBIENT_GHOST_MAX, AMBIENT_GHOST_SIZE_PX, AMBIENT_KEEP_OUT_MARGIN_PX, AMBIENT_STAGE_GHOSTS } from '../constants';
import type { Rect } from '../stage/rect';
import { motionBarControl } from '../ui/components/motionToggle';
import { topBar } from '../ui/components/topbar';
import { ambientLayer, type FrameHost } from './layer';
import { createMotionStore, type StorageLike } from './motion';
import { staticSpots } from './sprites';

const BOUNDS: Rect = { x: 0, y: 0, w: 1280, h: 720 };
const WORK: Rect = { x: 16, y: 72, w: 900, h: 500 };

/** A frame host the test drives by hand. `scheduled` counts every request ever made. */
function fakeFrames(): FrameHost & { scheduled: number; cancelled: number; pending(): boolean; flush(t: number): void } {
  let next = 1;
  const queue = new Map<number, (t: number) => void>();
  const host = {
    scheduled: 0,
    cancelled: 0,
    requestAnimationFrame(cb: (t: number) => void): number {
      host.scheduled++;
      const id = next++;
      queue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id: number): void {
      if (queue.delete(id)) host.cancelled++;
    },
    pending: () => queue.size > 0,
    flush(t: number): void {
      const cbs = [...queue.values()];
      queue.clear();
      for (const cb of cbs) cb(t);
    },
  };
  return host;
}

function memory(): StorageLike {
  const d = new Map<string, string>();
  return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v) };
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}
afterEach(() => setVisibility('visible'));

function positions(layer: { element: HTMLElement }): Array<{ x: number; y: number; shown: boolean }> {
  return [...layer.element.querySelectorAll<HTMLElement>('.bones-ambient-ghost')].map((s) => {
    const m = /translate3d\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px, 0\)/.exec(s.style.transform);
    return { x: Number(m?.[1]), y: Number(m?.[2]), shown: s.style.display !== 'none' };
  });
}
function make(opts: { reduced?: boolean; count?: number } = {}) {
  const frames = fakeFrames();
  const store = createMotionStore({ reduced: opts.reduced ?? false, storage: memory(), doc: document });
  const layer = ambientLayer(document, frames, store, opts.count ?? AMBIENT_STAGE_GHOSTS);
  layer.setBounds(BOUNDS);
  layer.setKeepOut([WORK]);
  return { frames, store, layer };
}
const overlapsWork = (p: { x: number; y: number }): boolean => {
  const g = AMBIENT_KEEP_OUT_MARGIN_PX;
  return p.x + AMBIENT_GHOST_SIZE_PX > WORK.x - g && p.x < WORK.x + WORK.w + g && p.y + AMBIENT_GHOST_SIZE_PX > WORK.y - g && p.y < WORK.y + WORK.h + g;
};

describe('ambientLayer is decorative (P15)', () => {
  it('has aria-hidden, no pointer events, no focusable descendant and no text', () => {
    const { layer } = make({ count: 4 });
    expect(layer.element.getAttribute('aria-hidden')).toBe('true');
    expect(layer.element.style.pointerEvents).toBe('none');
    expect(layer.element.querySelector('button, a[href], input, select, textarea, [tabindex]')).toBeNull();
    expect(layer.element.textContent).toBe('');
    expect(layer.element.querySelectorAll('.bones-ambient-ghost')).toHaveLength(4);
    layer.destroy();
  });

  it('caps the ghosts at AMBIENT_GHOST_MAX', () => {
    const { layer } = make({ count: 50 });
    expect(layer.element.querySelectorAll('.bones-ambient-ghost')).toHaveLength(AMBIENT_GHOST_MAX);
    layer.destroy();
  });
});

describe('ambientLayer under reduced motion or Motion off (P12)', () => {
  it('schedules no frame, and the ghosts sit at the static spots and never move', () => {
    const { frames, layer } = make({ reduced: true, count: 3 });
    expect(frames.scheduled).toBe(0);
    const want = staticSpots(3, BOUNDS, [WORK], AMBIENT_GHOST_SIZE_PX);
    const got = positions(layer).filter((p) => p.shown);
    expect(got).toEqual(want.map((s) => ({ x: s.x, y: s.y, shown: true })));
    frames.flush(1000);
    frames.flush(5000);
    expect(positions(layer).filter((p) => p.shown)).toEqual(got);
    expect(frames.scheduled).toBe(0);
    layer.destroy();
  });

  it('the Motion toggle cannot turn motion on against the OS setting', () => {
    const { frames, store, layer } = make({ reduced: true });
    const bar = topBar(document, { appName: 'S', controls: [motionBarControl(store)] });
    bar.control('motion')?.click();
    store.setUser(true);
    expect(store.get()).toBe('off');
    expect(frames.scheduled).toBe(0);
    layer.destroy();
  });

  it('turning motion off stops the loop and returns the ghosts to their static spots; turning it on resumes', () => {
    const { frames, store, layer } = make({ count: 3 });
    expect(frames.pending()).toBe(true);
    const still = staticSpots(3, BOUNDS, [WORK], AMBIENT_GHOST_SIZE_PX).map((r) => ({ x: r.x, y: r.y, shown: true }));
    const drifting = positions(layer);
    for (let t = 0; t <= 4000; t += 40) frames.flush(t);
    expect(positions(layer)).not.toEqual(drifting);
    store.setUser(false);
    expect(frames.pending()).toBe(false);
    expect(positions(layer)).toEqual(still);
    const before = frames.scheduled;
    store.setUser(true);
    expect(frames.scheduled).toBe(before + 1);
    layer.destroy();
  });
});

describe('ambientLayer loop (P15)', () => {
  it('drifts while motion is on, at most once per AMBIENT_FRAME_MS, and never over the work', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 400 }), { minLength: 1, maxLength: 60 }), (gaps) => {
        const { frames, layer } = make({ count: 4 });
        let t = 0;
        for (const g of gaps) {
          t += g;
          frames.flush(t);
          for (const p of positions(layer)) if (p.shown) expect(overlapsWork(p)).toBe(false);
        }
        layer.destroy();
      }),
    );
  });

  it('skips frames that come sooner than AMBIENT_FRAME_MS', () => {
    const { frames, layer } = make({ count: 2 });
    frames.flush(1000);
    const a = JSON.stringify(positions(layer));
    frames.flush(1000 + AMBIENT_FRAME_MS - 1);
    expect(JSON.stringify(positions(layer))).toBe(a);
    frames.flush(1000 + AMBIENT_FRAME_MS - 1 + 200);
    expect(JSON.stringify(positions(layer))).not.toBe(a);
    layer.destroy();
  });

  it('a hidden tab cancels the frame, and visible resumes it only when motion is on', () => {
    const { frames, store, layer } = make();
    expect(frames.pending()).toBe(true);
    setVisibility('hidden');
    expect(frames.pending()).toBe(false);
    expect(frames.cancelled).toBeGreaterThan(0);
    setVisibility('visible');
    expect(frames.pending()).toBe(true);
    store.setUser(false);
    setVisibility('hidden');
    setVisibility('visible');
    expect(frames.pending()).toBe(false);
    layer.destroy();
  });

  it('does not start while the tab is hidden', () => {
    setVisibility('hidden');
    const { frames, layer } = make();
    expect(frames.pending()).toBe(false);
    setVisibility('visible');
    expect(frames.pending()).toBe(true);
    layer.destroy();
  });

  it('moves or hides a ghost that a new keep-out rectangle covers, before the next frame', () => {
    const { frames, layer } = make({ count: 3 });
    const before = positions(layer).filter((p) => p.shown);
    expect(before.length).toBeGreaterThan(0);
    const target = before[0] as { x: number; y: number };
    const cover: Rect = { x: target.x - 20, y: target.y - 20, w: 100, h: 100 };
    layer.setKeepOut([WORK, cover]);
    expect(frames.scheduled).toBeGreaterThan(0);
    const g = AMBIENT_KEEP_OUT_MARGIN_PX;
    for (const p of positions(layer)) {
      if (!p.shown) continue;
      const hit = p.x + AMBIENT_GHOST_SIZE_PX > cover.x - g && p.x < cover.x + cover.w + g && p.y + AMBIENT_GHOST_SIZE_PX > cover.y - g && p.y < cover.y + cover.h + g;
      expect(hit).toBe(false);
    }
    layer.destroy();
  });

  it('hides every ghost when a dialog covers the whole viewport, and brings them back when it closes', () => {
    const { layer } = make({ count: 3 });
    layer.setKeepOut([BOUNDS]);
    expect(positions(layer).every((p) => !p.shown)).toBe(true);
    layer.setKeepOut([WORK]);
    expect(positions(layer).some((p) => p.shown)).toBe(true);
    layer.destroy();
  });

  it('destroy stops the loop, removes the element and the listeners', () => {
    const { frames, store, layer } = make();
    document.body.append(layer.element);
    layer.destroy();
    expect(frames.pending()).toBe(false);
    expect(document.body.contains(layer.element)).toBe(false);
    const n = frames.scheduled;
    setVisibility('hidden');
    setVisibility('visible');
    store.setUser(false);
    store.setUser(true);
    expect(frames.scheduled).toBe(n);
  });
});

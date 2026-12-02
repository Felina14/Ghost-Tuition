import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createMotionStore } from '../ambient/motion';
import { createHomeLoop } from './homeLoop';
import { createMotionGate, type VisibilityDoc } from './motionGate';

/** Requirements: slow means under 20 fps for 2 seconds. */
const FLOOR_MS = 1000 / 20;
const WINDOW_MS = 2000;

/** A fake frame scheduler and clock. `tick(ms)` advances the clock and runs the one pending frame, if any. */
function rig() {
  let now = 1000;
  let nextId = 1;
  let pending: { id: number; cb: (t: number) => void } | null = null;
  let requests = 0;
  const fns = new Set<() => void>();
  let visibility = 'visible';
  const doc: VisibilityDoc = {
    get visibilityState() {
      return visibility;
    },
    addEventListener: (_t, fn) => void fns.add(fn),
    removeEventListener: (_t, fn) => void fns.delete(fn),
  };
  const store = createMotionStore({ reduced: false });
  const gate = createMotionGate(store, doc);
  const frames: { dt: number; pointer: unknown }[] = [];
  let slow = 0;
  const loop = createHomeLoop({
    raf: (cb) => {
      requests += 1;
      pending = { id: nextId++, cb };
      return pending.id;
    },
    caf: (id) => {
      if (pending?.id === id) pending = null;
    },
    now: () => now,
    gate,
    onFrame: (dt, pointer) => void frames.push({ dt, pointer }),
    onSlow: () => void (slow += 1),
  });
  return {
    loop,
    frames,
    store,
    slow: () => slow,
    requests: () => requests,
    pending: () => pending !== null,
    tick(ms: number) {
      now += ms;
      const p = pending;
      pending = null;
      p?.cb(now);
    },
    hide(hidden: boolean) {
      visibility = hidden ? 'hidden' : 'visible';
      [...fns].forEach((fn) => fn());
    },
  };
}

describe('home loop (P36 loop part, P37 governor part, P38 frame part)', () => {
  it('P36: makes exactly one frame request per frame', () => {
    const r = rig();
    r.loop.start();
    expect(r.requests()).toBe(1);
    for (let i = 1; i <= 10; i += 1) {
      r.tick(16);
      expect(r.requests()).toBe(1 + i);
    }
    expect(r.frames).toHaveLength(10);
  });

  it('P36: hidden cancels the frame and nothing runs while hidden; visible resumes', () => {
    const r = rig();
    r.loop.start();
    r.tick(16);
    r.hide(true);
    expect(r.pending()).toBe(false);
    const before = r.frames.length;
    r.tick(16);
    r.tick(5000);
    expect(r.frames).toHaveLength(before);
    r.hide(false);
    expect(r.pending()).toBe(true);
    r.tick(16);
    // The first frame after a pause has dt 0: the time hidden is not a long frame.
    expect(r.frames[r.frames.length - 1]?.dt).toBe(0);
  });

  it('stops when motion goes off and resumes when it is back; stop() ends it for good', () => {
    const r = rig();
    r.loop.start();
    r.store.setUser(false);
    expect(r.pending()).toBe(false);
    r.store.setUser(true);
    expect(r.pending()).toBe(true);
    r.loop.stop();
    expect(r.pending()).toBe(false);
    r.store.setUser(false);
    r.store.setUser(true);
    expect(r.pending()).toBe(false);
  });

  it('passes the stored pointer and the frame time to onFrame', () => {
    const r = rig();
    r.loop.start();
    r.loop.setPointer({ x: 3, y: 4 });
    r.tick(16);
    r.tick(17);
    expect(r.frames[1]).toEqual({ dt: 17, pointer: { x: 3, y: 4 } });
    r.loop.setPointer(null);
    r.tick(16);
    expect(r.frames[2]?.pointer).toBeNull();
  });

  it('P37: frames slower than 20 fps for 2 s call onSlow; fast frames do not', () => {
    const slowRig = rig();
    slowRig.loop.start();
    for (let t = 0; t < WINDOW_MS + 300; t += 100) slowRig.tick(100);
    expect(slowRig.slow()).toBeGreaterThanOrEqual(1);

    const fastRig = rig();
    fastRig.loop.start();
    for (let t = 0; t < WINDOW_MS * 3; t += 16) fastRig.tick(16);
    expect(fastRig.slow()).toBe(0);
  });

  it('P37 (property): for a constant frame time, onSlow fires exactly when the frame rate is under 20 fps', () => {
    fc.assert(
      fc.property(fc.integer({ min: 8, max: 120 }), (ms) => {
        // Away from the 50 ms seam, where rounding of the window makes either answer right.
        if (Math.abs(ms - FLOOR_MS) <= 2) return;
        const r = rig();
        r.loop.start();
        for (let t = 0; t <= WINDOW_MS * 2; t += ms) r.tick(ms);
        expect(r.slow() > 0).toBe(ms > FLOOR_MS);
      }),
    );
  });

  it('P38: the loop reads no layout', () => {
    const src = readFileSync(new URL('./homeLoop.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/getBoundingClientRect|offsetWidth|offsetHeight|clientWidth|clientHeight|scrollHeight|scrollWidth|getComputedStyle/);
  });
});

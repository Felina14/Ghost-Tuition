// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_STROKE_POINTS } from '../board/constants';
import type { Stroke } from '../../../skeleton/index';
import { createAttemptStore } from './attemptStore';
import {
  createCanvasSurface, createDomPointerSource, createTouchCanvasController, mountTouchCanvas,
  type PointerSource, type TrailSurface,
} from './touchCanvas';
import type { PointerInput, PointerKind } from './touch';

// ---- Fakes ------------------------------------------------------------------------------------

function fakeSource(width = 400) {
  let handler: ((i: PointerInput) => void) | null = null;
  const captured: number[] = [];
  const source: PointerSource = {
    onPointer(h) {
      handler = h;
      return () => void (handler = null);
    },
    width: () => width,
    capture: (id) => void captured.push(id),
  };
  const send = (kind: PointerKind, pointerId: number, x: number, y: number, isPrimary = true, t = 0): void => handler?.({ kind, pointerId, isPrimary, x, y, t });
  return { source, send, captured, attached: () => handler !== null };
}

function fakeSurface() {
  const log: string[] = [];
  const drawn: { x: number; y: number }[][][] = []; // per redraw: the strokes drawn
  let current: { x: number; y: number }[][] = [];
  const surface: TrailSurface = {
    clear: () => {
      log.push('clear');
      if (current.length > 0 || drawn.length === 0) drawn.push(current);
      current = [];
    },
    drawStroke: (p) => {
      log.push(`stroke:${p.length}`);
      current.push([...p]);
    },
  };
  return { surface, log, strokesNow: () => current, history: drawn };
}

function setup(initialActive = true) {
  const src = fakeSource();
  const surf = fakeSurface();
  const store = createAttemptStore();
  const delivered: Stroke[] = [];
  const controller = createTouchCanvasController({ source: src.source, surface: surf.surface, store, initialActive, onStroke: (s) => void delivered.push(s) });
  return { ...src, ...surf, store, delivered, controller };
}

/** Draws one finger stroke along the x axis. */
function draw(t: ReturnType<typeof setup>, id = 1, from = 0, to = 200): void {
  t.send('down', id, from, 50);
  t.send('move', id, (from + to) / 2, 50);
  t.send('up', id, to, 50);
}

// ---- 10.4 controller with a fake PointerSource and a fake surface ------------------------------

describe('Touch_Canvas controller', () => {
  it('captures the pointer on pointerdown so a stroke continues past the canvas edge, and delivers the stroke on up', () => {
    const t = setup();
    t.send('down', 7, 10, 10);
    expect(t.captured).toEqual([7]);
    t.send('move', 7, 450, 10); // outside the 400 px width: still part of the stroke
    t.send('up', 7, 500, 10);
    expect(t.delivered).toHaveLength(1);
    expect(t.delivered[0]!.source).toBe('touch');
    expect(t.delivered[0]!.points.map((p) => p.x)).toEqual([10 / 400, 450 / 400, 500 / 400]);
    expect(t.store.state().strokes).toEqual(t.delivered); // also in the buffer
    expect(t.controller.open()).toBeNull();
  });

  it('ignores a second pointer while a stroke is in progress, and captures only the primary one', () => {
    const t = setup();
    t.send('down', 1, 0, 0);
    t.send('down', 2, 300, 300, false);
    t.send('move', 2, 350, 350, false);
    t.send('up', 2, 350, 350, false);
    expect(t.captured).toEqual([1]);
    t.send('move', 1, 100, 0);
    t.send('up', 1, 200, 0);
    expect(t.delivered).toHaveLength(1);
    expect(t.delivered[0]!.points).toHaveLength(3);
  });

  it('pointercancel discards the stroke and delivers nothing', () => {
    const t = setup();
    t.send('down', 1, 0, 0);
    t.send('move', 1, 100, 0);
    expect(t.controller.open()?.points).toHaveLength(2);
    t.send('cancel', 1, 0, 0);
    expect(t.delivered).toEqual([]);
    expect(t.store.state().strokes).toEqual([]);
    expect(t.controller.open()).toBeNull();
    expect(t.strokesNow()).toEqual([]); // and the trail is gone
  });

  it('lostpointercapture without pointerup delivers what was drawn', () => {
    const t = setup();
    t.send('down', 1, 0, 0);
    t.send('move', 1, 100, 0);
    t.send('lostcapture', 1, 0, 0);
    expect(t.delivered).toHaveLength(1);
  });

  it('does nothing and captures nothing while the gate is not Active, and discards a stroke when it stops being Active', () => {
    const off = setup(false);
    draw(off);
    expect(off.delivered).toEqual([]);
    expect(off.captured).toEqual([]);
    expect(off.store.state().strokes).toEqual([]);

    const t = setup();
    t.send('down', 1, 0, 0);
    t.send('move', 1, 100, 0);
    t.controller.setActive(false);
    expect(t.controller.open()).toBeNull();
    t.send('up', 1, 200, 0);
    expect(t.delivered).toEqual([]);
    expect(t.strokesNow()).toEqual([]);
    t.controller.setActive(true);
    draw(t, 2);
    expect(t.delivered).toHaveLength(1);
  });

  it('redraws the trail from the attempt buffer, in width units, and again when the buffer changes', () => {
    const t = setup();
    draw(t, 1, 0, 200);
    draw(t, 2, 40, 240);
    expect(t.strokesNow()).toHaveLength(2);
    expect(t.strokesNow()[0]!.map((p) => p.x)).toEqual([0, 0.25, 0.5]);
    t.store.undoLast(); // the buffer changed from outside: the trail follows
    expect(t.strokesNow()).toHaveLength(1);
    t.store.clear();
    expect(t.strokesNow()).toEqual([]);
  });

  it('shows the stroke in progress on the trail while the finger is down', () => {
    const t = setup();
    t.send('down', 1, 0, 0);
    t.send('move', 1, 100, 0);
    expect(t.strokesNow()).toHaveLength(1);
    expect(t.strokesNow()[0]).toHaveLength(2);
  });

  it('keeps no pixel data: it only asks the surface to clear and to draw strokes from stroke data', () => {
    const t = setup();
    draw(t);
    expect(t.log.every((l) => l === 'clear' || /^stroke:\d+$/.test(l))).toBe(true);
    // The surface interface has no way to read pixels back at all.
    expect(Object.keys(t.surface).sort()).toEqual(['clear', 'drawStroke']);
  });

  it('clear() empties the buffer and the drawing, and destroy() unsubscribes, so later input does nothing', () => {
    const t = setup();
    draw(t);
    t.controller.clear();
    expect(t.store.state().strokes).toEqual([]);
    expect(t.strokesNow()).toEqual([]);
    t.controller.destroy();
    expect(t.attached()).toBe(false);
    draw(t, 3);
    expect(t.delivered).toHaveLength(1); // the one drawn before clear; nothing after destroy
  });

  it('a stroke that reaches the point cap is delivered and the trail keeps drawing from the buffer', () => {
    const t = setup();
    t.send('down', 1, 0, 0);
    for (let i = 1; i <= MAX_STROKE_POINTS + 3; i += 1) t.send('move', 1, i * 5, 0);
    expect(t.delivered).toHaveLength(1);
    expect(t.delivered[0]!.points).toHaveLength(MAX_STROKE_POINTS);
    expect(t.controller.open()).toBeNull();
  });
});

// ---- Canvas surface: no pixels read back -------------------------------------------------------

describe('canvas surface', () => {
  function fakeCanvas() {
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_t, name) => {
          if (['getImageData', 'toDataURL', 'toBlob'].includes(String(name))) throw new Error(`${String(name)} must never be used`);
          return (...a: unknown[]) => void calls.push(`${String(name)}(${a.length})`);
        },
        set: () => true,
      },
    );
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
      toDataURL: () => { throw new Error('toDataURL must never be used'); },
      toBlob: () => { throw new Error('toBlob must never be used'); },
    } as unknown as HTMLCanvasElement;
    return { canvas, calls };
  }

  it('draws lines in pixels from width units, a dot for a tap, and never reads pixels back', () => {
    const { canvas, calls } = fakeCanvas();
    const s = createCanvasSurface(canvas, { line: '#6ee7c8' });
    s.clear();
    s.drawStroke([{ x: 0, y: 0 }, { x: 0.5, y: 0.25 }]);
    s.drawStroke([{ x: 0.1, y: 0.1 }]);
    s.drawStroke([]);
    expect(calls).toContain('clearRect(4)');
    expect(calls).toContain('lineTo(2)');
    expect(calls).toContain('arc(5)');
    expect(calls.some((c) => /getImageData|toDataURL|toBlob/.test(c))).toBe(false);
  });
});

// ---- DOM binding and mounted element ------------------------------------------------------------

describe('mounted Touch_Canvas (jsdom)', () => {
  afterEach(() => void vi.restoreAllMocks());

  function dispatch(el: HTMLElement, type: string, props: Record<string, unknown>): void {
    const e = new Event(type, { bubbles: true, cancelable: true });
    for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v, configurable: true });
    el.dispatchEvent(e);
  }
  const rect = (left: number, top: number, width: number): DOMRect => ({ left, top, width, height: width, right: left + width, bottom: top + width, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  function mount(initialActive = true) {
    const ctxCalls: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
      new Proxy({}, { get: (_t, n) => (...a: unknown[]) => void ctxCalls.push(`${String(n)}(${a.length})`), set: () => true })) as never);
    const store = createAttemptStore();
    const strokes: Stroke[] = [];
    const root = document.createElement('div');
    document.body.append(root);
    const m = mountTouchCanvas(document, root, { label: 'Write the letter here', store, initialActive, colors: { line: '#fff' }, onStroke: (s) => void strokes.push(s) });
    m.element.getBoundingClientRect = () => rect(100, 50, 400);
    const captures: number[] = [];
    m.element.setPointerCapture = (id: number) => void captures.push(id);
    return { ...m, store, strokes, captures, ctxCalls, root };
  }

  it('is a keyboard-reachable canvas with an accessible name, and finger drawing does not scroll or zoom (touch-action: none)', () => {
    const m = mount();
    expect(m.element.tagName).toBe('CANVAS');
    expect(m.element.tabIndex).toBe(0);
    expect(m.element.getAttribute('aria-label')).toBe('Write the letter here');
    expect(m.element.getAttribute('role')).toBe('img');
    expect(m.element.style.touchAction).toBe('none');
    expect(m.element.className).toContain('bones-touch-canvas');
    expect(m.root.contains(m.element)).toBe(true);
  });

  it('turns DOM pointer events into strokes, with coordinates from the element corner divided by its width', () => {
    const m = mount();
    dispatch(m.element, 'pointerdown', { pointerId: 3, isPrimary: true, clientX: 100, clientY: 50, timeStamp: 1 });
    dispatch(m.element, 'pointermove', { pointerId: 3, isPrimary: true, clientX: 300, clientY: 150, timeStamp: 2 });
    dispatch(m.element, 'pointerup', { pointerId: 3, isPrimary: true, clientX: 500, clientY: 250, timeStamp: 3 });
    expect(m.captures).toEqual([3]);
    expect(m.strokes).toHaveLength(1);
    expect(m.strokes[0]!.points).toEqual([{ x: 0, y: 0, t: 1 }, { x: 0.5, y: 0.25, t: 2 }, { x: 1, y: 0.5, t: 3 }]);
    expect(m.store.state().strokes).toHaveLength(1);
  });

  it('uses every coalesced sample of a move event when the browser provides them', () => {
    const m = mount();
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 100, clientY: 50, timeStamp: 1 });
    const sample = (x: number, t: number) => ({ pointerId: 1, isPrimary: true, clientX: x, clientY: 50, timeStamp: t });
    dispatch(m.element, 'pointermove', { pointerId: 1, isPrimary: true, clientX: 300, clientY: 50, timeStamp: 4, getCoalescedEvents: () => [sample(180, 2), sample(240, 3), sample(300, 4)] });
    dispatch(m.element, 'pointerup', { pointerId: 1, isPrimary: true, clientX: 300, clientY: 50, timeStamp: 5 });
    expect(m.strokes[0]!.points.map((p) => p.t)).toEqual([1, 2, 3, 4]); // the final up repeats the last point and is dropped as too close
  });

  it('ignores a non-primary pointer, discards on pointercancel, and survives a pointer that cannot be captured', () => {
    const m = mount();
    m.element.setPointerCapture = () => { throw new Error('gone'); };
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 80, timeStamp: 1 });
    dispatch(m.element, 'pointerdown', { pointerId: 2, isPrimary: false, clientX: 400, clientY: 400, timeStamp: 2 });
    dispatch(m.element, 'pointercancel', { pointerId: 1, isPrimary: true, clientX: 0, clientY: 0, timeStamp: 3 });
    expect(m.strokes).toEqual([]);
    expect(m.controller.open()).toBeNull();
  });

  it('does not react while the gate is not Active, and the controller can switch it on', () => {
    const m = mount(false);
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 80, timeStamp: 1 });
    dispatch(m.element, 'pointerup', { pointerId: 1, isPrimary: true, clientX: 250, clientY: 80, timeStamp: 2 });
    expect(m.strokes).toEqual([]);
    expect(m.captures).toEqual([]);
    m.controller.setActive(true);
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 80, timeStamp: 3 });
    dispatch(m.element, 'pointerup', { pointerId: 1, isPrimary: true, clientX: 250, clientY: 80, timeStamp: 4 });
    expect(m.strokes).toHaveLength(1);
  });

  it('keeps no pixel data and stops listening on destroy', () => {
    const m = mount();
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 80, timeStamp: 1 });
    dispatch(m.element, 'pointerup', { pointerId: 1, isPrimary: true, clientX: 250, clientY: 80, timeStamp: 2 });
    expect(m.ctxCalls.some((c) => /getImageData|toDataURL|toBlob/.test(c))).toBe(false);
    m.controller.destroy();
    dispatch(m.element, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 80, timeStamp: 3 });
    dispatch(m.element, 'pointerup', { pointerId: 1, isPrimary: true, clientX: 250, clientY: 80, timeStamp: 4 });
    expect(m.strokes).toHaveLength(1);
    expect(m.store.state().strokes).toEqual([]);
  });

  it('the DOM pointer source reports the element width and unsubscribes', () => {
    const el = document.createElement('div');
    el.getBoundingClientRect = () => rect(0, 0, 321);
    const src = createDomPointerSource(el);
    const seen: PointerInput[] = [];
    const off = src.onPointer((i) => void seen.push(i));
    expect(src.width()).toBe(321);
    dispatch(el, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 5, clientY: 6, timeStamp: 9 });
    off();
    dispatch(el, 'pointerdown', { pointerId: 1, isPrimary: true, clientX: 5, clientY: 6, timeStamp: 10 });
    expect(seen).toEqual([{ kind: 'down', pointerId: 1, isPrimary: true, x: 5, y: 6, t: 9 }]);
  });
});

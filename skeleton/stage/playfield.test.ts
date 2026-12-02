// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPlayfield } from './playfield';
import type { DrawSurface, PlayfieldKey, PlayfieldTap } from './playfield';

interface Rig {
  frames: ((t: number) => void)[];
  cancelled: number[];
  raf: (cb: (t: number) => void) => number;
  caf: (h: number) => void;
}
const rig = (): Rig => {
  const r: Rig = {
    frames: [],
    cancelled: [],
    raf: (cb) => (r.frames.push(cb), r.frames.length),
    caf: (h) => void r.cancelled.push(h),
  };
  return r;
};

beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => void (document.body.innerHTML = ''));

const make = (over: { onKey?: (k: PlayfieldKey) => boolean; onTap?: (t: PlayfieldTap) => void } = {}, r: Rig = rig()) => {
  const root = document.createElement('div');
  document.body.append(root);
  const field = createPlayfield(document, root, { label: 'A game', hint: 'Press keys.', hooks: over, raf: r.raf, caf: r.caf });
  return { root, field, r, stage: root.querySelector('.playfield') as HTMLElement, canvas: root.querySelector('canvas') as HTMLCanvasElement };
};

describe('playfield (photo-run Req 4.1 to 4.4)', () => {
  it('is one focusable group with an accessible name, a visible hint tied to it, and a hidden canvas', () => {
    const { stage, root, canvas } = make();
    expect(stage.tabIndex).toBe(0);
    expect(stage.getAttribute('role')).toBe('group');
    expect(stage.getAttribute('aria-label')).toBe('A game');
    const hint = root.querySelector(`#${stage.getAttribute('aria-describedby')}`);
    expect(hint?.textContent).toBe('Press keys.');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
  });

  it('passes keys on with repeat and shift, prevents the default only when the hook used the key, and ignores Ctrl, Alt and Meta combinations', () => {
    const seen: PlayfieldKey[] = [];
    const { stage } = make({ onKey: (k) => (seen.push(k), k.key === 'ArrowLeft') });
    const press = (key: string, init: KeyboardEventInit = {}): boolean => stage.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    expect(press('ArrowLeft')).toBe(false);
    expect(press('x')).toBe(true);
    press('ArrowLeft', { repeat: true, shiftKey: true });
    press('ArrowLeft', { ctrlKey: true });
    press('a', { metaKey: true });
    expect(seen).toEqual([
      { key: 'ArrowLeft', repeat: false, shift: false },
      { key: 'x', repeat: false, shift: false },
      { key: 'ArrowLeft', repeat: true, shift: true },
    ]);
  });

  it('gives a click as a share of the stage, so the left and right halves can be told apart, and clamps it', () => {
    const taps: PlayfieldTap[] = [];
    const { stage, canvas } = make({ onTap: (t) => taps.push(t) });
    canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200, right: 500, bottom: 250, x: 100, y: 50, toJSON: () => ({}) });
    stage.dispatchEvent(new MouseEvent('click', { clientX: 150, clientY: 100, bubbles: true }));
    stage.dispatchEvent(new MouseEvent('click', { clientX: 450, clientY: 240, bubbles: true }));
    stage.dispatchEvent(new MouseEvent('click', { clientX: 0, clientY: 9999, bubbles: true }));
    expect(taps).toEqual([{ x: 0.125, y: 0.25 }, { x: 0.875, y: 0.95 }, { x: 0, y: 1 }]);
  });

  it('ignores a click when the stage has no size yet', () => {
    const taps: PlayfieldTap[] = [];
    const { stage } = make({ onTap: (t) => taps.push(t) });
    stage.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, bubbles: true }));
    expect(taps).toEqual([]);
  });

  it('runs the frame loop: the first frame has dt 0, later ones the time since the previous in seconds, and it stops when asked', () => {
    const r = rig();
    const { field } = make({}, r);
    const dts: number[] = [];
    field.start((dt) => dts.push(dt));
    r.frames[0]?.(1000);
    r.frames[1]?.(1016);
    r.frames[2]?.(1066);
    expect(dts[0]).toBe(0);
    expect(dts[1]).toBeCloseTo(0.016, 9);
    expect(dts[2]).toBeCloseTo(0.05, 9);
    field.stop();
    expect(r.cancelled).toHaveLength(1);
  });

  it('skips frames while the page is hidden and restarts dt from 0 when it is shown again', () => {
    const r = rig();
    const { field } = make({}, r);
    const dts: number[] = [];
    field.start((dt) => dts.push(dt));
    r.frames[0]?.(0);
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    r.frames[1]?.(5000);
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    r.frames[2]?.(9000);
    expect(dts).toEqual([0, 0]);
  });

  it('does not start a second loop when started twice, and destroy stops it and removes the stage', () => {
    const r = rig();
    const { field, root } = make({}, r);
    field.start(() => undefined);
    field.start(() => undefined);
    expect(r.frames).toHaveLength(1);
    field.destroy();
    expect(r.cancelled).toHaveLength(1);
    expect(root.querySelector('.playfield')).toBeNull();
  });

  it('paints through a narrow surface sized in CSS pixels, and does nothing when there is no drawing context', () => {
    const { field, canvas } = make();
    canvas.getContext = (() => null) as unknown as typeof canvas.getContext;
    let called = 0;
    field.paint(() => void called++);
    expect(called).toBe(0);
    const calls: string[] = [];
    canvas.getContext = (() => ({ setTransform: () => calls.push('t'), clearRect: () => calls.push('c') })) as unknown as typeof canvas.getContext;
    let size: [number, number] = [0, 0];
    field.paint((s: DrawSurface, w, h) => {
      size = [w, h];
      expect(s).toBeDefined();
    });
    expect(calls).toEqual(['t', 'c']);
    expect(size).toEqual([640, 480]);
  });

  it('gives a token colour, or currentColor when the token is not set', () => {
    const { field, stage } = make();
    expect(field.token('bone')).toBe('currentColor');
    stage.style.setProperty('--bones-bone', ' #f4efe4 ');
    expect(field.token('bone')).toBe('#f4efe4');
  });
});

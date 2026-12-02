// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountRun, RUN_HINT } from '../play/run';
import type { RunScreen } from '../play/run';
import type { RunAssets } from '../draw/render';
import type { RunLevel, RunState } from '../game/types';

const bmp = (w = 10, h = 10): ImageBitmap => ({ width: w, height: h, close: () => undefined }) as unknown as ImageBitmap;
const assets: RunAssets = { photo: bmp(), hero: bmp(), monster: bmp(), treasure: bmp() };

/** A drawing context that accepts every call, so the frame loop runs in jsdom. */
const fakeCtx = new Proxy({ createLinearGradient: () => ({ addColorStop: () => undefined }) } as Record<string, unknown>, { get: (t, n: string) => (n in t ? t[n] : () => undefined), set: (t, n: string, v) => ((t[n] = v), true) });
HTMLCanvasElement.prototype.getContext = (() => fakeCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

interface Rig {
  root: HTMLElement;
  screen: RunScreen;
  ended: RunState[];
  frame(dtMs: number, times?: number): void;
  scheduled(): number;
}
function rig(level: RunLevel = 'L1', seed = 3): Rig {
  const root = document.createElement('div');
  document.body.append(root);
  const queue: ((t: number) => void)[] = [];
  const ended: RunState[] = [];
  let now = 0;
  const screen = mountRun(document, root, { assets, level, seed, onEnd: (s) => ended.push(s), raf: (cb) => (queue.push(cb), queue.length), caf: () => void (queue.length = 0) });
  return {
    root,
    screen,
    ended,
    scheduled: () => queue.length,
    frame: (dtMs, times = 1) => {
      for (let i = 0; i < times; i++) {
        const cb = queue.shift();
        if (!cb) return;
        now += dtMs;
        cb(now);
      }
    },
  };
}
const stageOf = (r: Rig): HTMLElement => r.root.querySelector('.playfield') as HTMLElement;
const press = (el: HTMLElement, key: string, repeat = false): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
const tapAt = (r: Rig, share: number): void => {
  const canvas = r.root.querySelector('canvas') as HTMLCanvasElement;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
  stageOf(r).dispatchEvent(new MouseEvent('click', { clientX: share * 400, clientY: 100, bubbles: true }));
};

beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => void (document.body.innerHTML = ''));

describe('run screen (Req 4.1 to 4.3, 4.6, 4.10)', () => {
  it('shows the header, the focusable stage with its key hint as visible text, and a polite live region', () => {
    const r = rig();
    expect(r.root.querySelector('.run-header')?.textContent).toContain('Lives: 3 of 3');
    expect(r.root.querySelector('.playfield-hint')?.textContent).toBe(RUN_HINT);
    expect(RUN_HINT).toMatch(/arrow keys/);
    expect(stageOf(r).tabIndex).toBe(0);
    expect(r.root.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('works with the keyboard alone: arrows and A and D move one lane per press', () => {
    const r = rig();
    r.frame(16);
    press(stageOf(r), 'ArrowLeft');
    r.frame(16);
    expect(r.screen.state().lane).toBe(-1);
    press(stageOf(r), 'd');
    r.frame(16);
    press(stageOf(r), 'D');
    r.frame(16);
    expect(r.screen.state().lane).toBe(1);
    press(stageOf(r), 'a');
    r.frame(16);
    expect(r.screen.state().lane).toBe(0);
  });

  it('moves once for one press even over many frames, ignores a held key, and does not prevent other keys', () => {
    const r = rig();
    r.frame(16);
    expect(press(stageOf(r), 'ArrowRight')).toBe(false);
    r.frame(16, 5);
    expect(r.screen.state().lane).toBe(1);
    press(stageOf(r), 'ArrowLeft', true);
    r.frame(16);
    expect(r.screen.state().lane).toBe(1);
    expect(press(stageOf(r), 'Tab')).toBe(true);
  });

  it('works with touch alone: the left half moves left and the right half moves right, the middle does nothing', () => {
    const r = rig();
    r.frame(16);
    tapAt(r, 0.8);
    r.frame(16);
    expect(r.screen.state().lane).toBe(1);
    tapAt(r, 0.5);
    r.frame(16);
    expect(r.screen.state().lane).toBe(1);
    tapAt(r, 0.1);
    r.frame(16);
    tapAt(r, 0.1);
    r.frame(16);
    expect(r.screen.state().lane).toBe(-1);
  });

  it('takes one request per frame: the newest of several in the same frame wins, one lane at most', () => {
    const r = rig();
    r.frame(16);
    press(stageOf(r), 'ArrowLeft');
    press(stageOf(r), 'ArrowRight');
    r.frame(16);
    expect(r.screen.state().lane).toBe(1);
  });

  it('announces the first next row once "Ready... Go" is over, and updates the header as the run goes on', () => {
    const r = rig();
    // No row before READY_S (3 s): 62 frames of 50 ms.
    r.frame(50, 62);
    expect(r.root.querySelector('[aria-live="polite"]')?.textContent).toMatch(/^Next row:/);
    expect(r.root.querySelector('.run-header')?.textContent).toMatch(/Score: [1-9]/);
  });

  it('ends exactly when lives reach 0: calls onEnd once, stops scheduling frames, announces the end, and shows empty hearts', () => {
    const r = rig('L4', 3);
    r.frame(50, 4000);
    expect(r.ended).toHaveLength(1);
    expect(r.ended[0]?.lives).toBe(0);
    expect(r.screen.state().status).toBe('ended');
    expect(r.scheduled()).toBe(0);
    expect(r.root.querySelector('[aria-live="polite"]')?.textContent).toMatch(/The run is over\. Your score is \d+\./);
    expect(r.root.querySelector('.run-header')?.textContent).toContain('Lives: 0 of 3');
    // Keys after the end change nothing.
    const lane = r.screen.state().lane;
    press(stageOf(r), 'ArrowLeft');
    r.frame(16);
    expect(r.screen.state().lane).toBe(lane);
  });

  it('removes everything it added when destroyed', () => {
    const r = rig();
    r.screen.destroy();
    expect(r.root.childElementCount).toBe(0);
    expect(r.scheduled()).toBe(0);
  });
});

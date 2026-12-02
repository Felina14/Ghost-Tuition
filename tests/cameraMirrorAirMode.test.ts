// @vitest-environment jsdom
// camera-mirror-fix, task 6 (bug 6, P-M15, P-M16): the abacus page opens with touch and keys, the board first, the camera off and an "Air mode (beta)" switch. The real
// shell, the real lesson screen, the real registered abacus App and the real tracker run here; only the camera device, the landmark models and the clock are fake.
// It lives in the host `tests/` folder because it mounts the real registered abacus App and reads Skeleton internals.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import { BOARD_MIN_WIDTH_RATIO, CALIBRATION_HOLD_DURATION_MS } from '../skeleton/constants';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell, type Shell } from '../skeleton/shell/shell';
import type { CameraSource, FrameScheduler, TimerHost } from '../skeleton/tracker/camera';
import type { HandResultLike, LandmarkerFactory } from '../skeleton/tracker/landmarkers';
import { createTracker } from '../skeleton/tracker/tracker';
import { handResultOfSynthetic, syntheticHand } from './arbitraries';

const NO_HANDS: HandResultLike = { landmarks: [], handedness: [] };
const flush = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** A page with the real shell and tracker, and a fake camera device that counts requests and stopped tracks. */
function page(opts: { cameraError?: string } = {}) {
  const count = { cameraRequests: 0, tracksStopped: 0, trackerLaunches: 0 };
  const results: { hands: HandResultLike } = { hands: handResultOfSynthetic(syntheticHand('right', 0.2, 0.6)) };
  const stream = { getTracks: () => [{ stop: () => void count.tracksStopped++ }] } as unknown as MediaStream;
  // A stand-in for the browser camera source: it counts each request to the device and stops every track when the handle is stopped.
  const fakeVideo = { videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement;
  const cameraSource: CameraSource = {
    async open() {
      count.cameraRequests++; // each call is one request to the device
      if (opts.cameraError) throw Object.assign(new Error(opts.cameraError), { name: opts.cameraError });
      return { video: fakeVideo, stream, stop: () => stream.getTracks().forEach((t) => t.stop()) };
    },
  };
  let pending: ((t: number) => void) | null = null;
  const scheduler: FrameScheduler & { emit(t: number): void } = {
    request: (cb) => ((pending = cb), 1),
    cancel: () => void (pending = null),
    emit(t) {
      const cb = pending;
      pending = null;
      cb?.(t);
    },
  };
  const timers: TimerHost = { setInterval: () => 1, clearInterval: () => undefined };
  const det = <T>(pick: () => T) => ({ close: () => undefined, detectForVideo: () => pick() });
  const factory: LandmarkerFactory = {
    createPose: async () => det(() => ({ landmarks: [] })),
    createHands: async () => det(() => results.hands),
    createFace: async () => det(() => ({ faceLandmarks: [] })),
  };
  const root = document.createElement('div');
  document.body.append(root);
  const frames: Array<() => void> = [];
  const win = { requestAnimationFrame: (cb: () => void) => (frames.push(cb), 1), cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, AudioContext: class { close = async () => undefined; }, crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() }, navigator: {}, matchMedia: undefined } as unknown as Window & typeof globalThis;
  const mountLesson = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const shell: Shell = createShell({
    doc: document,
    root,
    registry: discoverRegistry(),
    createTracker: (config, callbacks) => {
      count.trackerLaunches++;
      return createTracker(config, { camera: cameraSource, factory, makeScheduler: () => scheduler, timers, now: () => 0, ...callbacks });
    },
    mountLesson,
    hasNonCameraPath: () => true,
    getRegistration: getAppRegistration,
  });
  shell.showHome();
  const q = <T extends Element>(sel: string): T | null => root.querySelector(sel) as T | null;
  const start = (): void => {
    const button = [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').startsWith('Start Phantom Abacus'));
    if (!button) throw new Error('no start button for the abacus');
    button.click();
  };
  const airSwitch = (): HTMLButtonElement => q<HTMLButtonElement>('button[role="switch"]') as HTMLButtonElement;
  const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const announced = (): string => [...root.querySelectorAll('.bones-sr-only[role="status"]')].map((e) => e.textContent ?? '').join('|');
  /** Runs tracker frames at 33 ms steps for `ms`, so calibration can finish. */
  let now = 0;
  const run = async (ms: number): Promise<void> => {
    const end = now + ms;
    while (now < end) {
      scheduler.emit((now += 33));
      await Promise.resolve();
    }
  };
  return { root, shell, count, results, q, start, airSwitch, key, announced, run, flush, tickFrames: () => frames.splice(0).forEach((f) => f()) };
}

let pages: Array<ReturnType<typeof page>> = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  for (const p of pages) p.shell.destroy();
  pages = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
const open = (o: Parameters<typeof page>[0] = {}) => {
  const p = page(o);
  pages.push(p);
  p.start();
  return p;
};

describe('P-M15: the abacus page starts with touch and keys, camera off', () => {
  // repro of (fixed by tasks 6.2 to 6.4) camera-mirror-fix 1.14: starting from the hub used to launch the camera path.
  it('starting the app from the hub opens no camera path: no tracker, no camera request, no picture, no zones, no tracking banner', () => {
    const p = open();
    expect(p.count.trackerLaunches).toBe(0);
    expect(p.count.cameraRequests).toBe(0);
    expect(p.q('.bones-preview')).toBeNull();
    expect(p.q('.bones-zones')).toBeNull();
    expect(p.q('.bones-pause-banner')).toBeNull();
    expect(p.q('.bones-you-stack')).toBeNull();
    expect(p.q('figure.bones-board')).not.toBeNull();
  });

  // repro of (fixed by task 6.4) camera-mirror-fix 1.14: there was no Air mode switch.
  it('has an "Air mode (beta)" switch: a native button, role switch, off, named, with its reason and a 48 px target', () => {
    const p = open();
    const sw = p.airSwitch();
    expect(sw).not.toBeNull();
    expect(sw.tagName).toBe('BUTTON');
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.getAttribute('aria-label')).toBe('Air mode (beta)');
    expect(sw.textContent).toContain('Off');
    expect(document.getElementById(sw.getAttribute('aria-describedby') ?? '')?.textContent ?? '').toMatch(/camera/i);
    const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/components.css'), 'utf8');
    expect(/\.bones-air-switch-button\s*\{[^}]*min-height:\s*48px/.test(css)).toBe(true);
    expect(sw.getAttribute('tabindex')).toBeNull(); // a button is a tab stop already, in DOM order
  });

  it('touch and keys work with the camera off, and the keyboard hints are visible text', () => {
    const p = open();
    const hints = [...(p.q('.bones-key-hints')?.querySelectorAll('li') ?? [])].map((li) => li.textContent ?? '');
    expect(hints.length).toBeGreaterThanOrEqual(3);
    expect(hints.join(' ')).toMatch(/Left and Right/);
    expect(hints.join(' ')).toMatch(/Enter/);
    p.key('ArrowUp');
    expect(p.announced()).toMatch(/ones: 1/);
    expect(p.count.cameraRequests).toBe(0);
  });

  it('turning it on asks for the camera once, shows the picture, zones and calibration, and keys keep working; turning it off stops the tracks and removes the camera block', async () => {
    const p = open();
    p.airSwitch().click();
    await p.flush();
    expect(p.count.trackerLaunches).toBe(1);
    expect(p.count.cameraRequests).toBe(1);
    expect(p.airSwitch().getAttribute('aria-checked')).toBe('true');
    expect(p.airSwitch().textContent).toContain('On');
    expect(p.q('.bones-preview')).not.toBeNull();
    expect(p.q('.bones-pause-banner')).not.toBeNull();
    // Calibration: one real right hand held for the calibration time. Touch and keys work all the while (the touch-and-keys gate stays in charge until frames flow).
    p.key('ArrowUp');
    expect(p.announced()).toMatch(/ones: 1/);
    await p.run(CALIBRATION_HOLD_DURATION_MS + 400);
    await p.flush();
    expect(p.q('.bones-zones')).not.toBeNull();
    p.tickFrames(); // the lesson screen reads the tracker's stream on every frame
    expect(p.q<HTMLElement>('.bones-zones')?.hidden).toBe(false); // the picture has a stream, so the guide shows
    expect(p.shell.view()).toBe('lesson');
    p.key('ArrowUp');
    expect(p.announced()).toMatch(/ones: 2/); // the bead state was kept: no remount
    expect(p.count.cameraRequests).toBe(1);
    // Off.
    p.airSwitch().click();
    expect(p.count.tracksStopped).toBe(1);
    expect(p.airSwitch().getAttribute('aria-checked')).toBe('false');
    expect(p.airSwitch().textContent).toContain('Off');
    for (const sel of ['.bones-preview', '.bones-zones', '.bones-pause-banner', '.bones-you-stack']) expect(p.q(sel), sel).toBeNull();
    p.key('ArrowUp');
    expect(p.announced()).toMatch(/ones: 3/);
    expect(p.count.cameraRequests).toBe(1);
  });

  it('turning it on and off again can repeat: one request each time and every track stopped', async () => {
    const p = open();
    for (let round = 1; round <= 3; round++) {
      p.airSwitch().click();
      await p.flush();
      expect(p.count.cameraRequests).toBe(round);
      p.airSwitch().click();
      expect(p.count.tracksStopped).toBe(round);
    }
  });

  it('leaving the page while Air mode is on stops the camera', async () => {
    const p = open();
    p.airSwitch().click();
    await p.flush();
    p.shell.showHome();
    expect(p.count.tracksStopped).toBe(1);
  });

  it('a refused camera puts the switch back to off with one sentence in the dock, and touch and keys keep working', async () => {
    const p = open({ cameraError: 'NotAllowedError' });
    p.airSwitch().click();
    await p.flush();
    expect(p.airSwitch().getAttribute('aria-checked')).toBe('false');
    expect(p.q('.bones-preview')).toBeNull();
    const card = p.q<HTMLElement>('.bones-status-dock .bones-status-card');
    expect(card?.dataset['open']).toBe('true');
    expect(card?.textContent).toMatch(/Camera access was not allowed/);
    expect((card?.textContent ?? '').split(/[.!?]\s/).length).toBeLessThanOrEqual(3); // short: the sentence and the reassurance
    p.key('ArrowUp');
    expect(p.announced()).toMatch(/ones: 1/);
    // Turning it on again clears the notice and tries again.
    p.airSwitch().click();
    expect(p.q<HTMLElement>('.bones-status-dock .bones-status-card')?.dataset['open']).toBe('false');
  });

  it('with no camera found the notice says so', async () => {
    const p = open({ cameraError: 'NotFoundError' });
    p.airSwitch().click();
    await p.flush();
    expect(p.q('.bones-status-dock .bones-status-card')?.textContent).toMatch(/No camera was found/);
    expect(p.airSwitch().getAttribute('aria-checked')).toBe('false');
  });
});

describe('P-M16: the board comes first', () => {
  // repro of (fixed by task 6.3) camera-mirror-fix 1.13: the board used to be below the camera block.
  // screens-look: the abacus board is a Look bar screen. The key list is in the info sheet, the switch is a row of the Tools tray, and the messages sit
  // beside the board, under Bones. The board still comes first in the page and in tab order.
  it('the board first, then the camera block when it is on, then the messages; the key list is in the info sheet and the switch in the tray', async () => {
    const p = open();
    const before = (a: Element | null, b: Element | null): boolean => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const board = p.q('figure.bones-board');
    expect(p.q('dialog .bones-key-hints')).not.toBeNull();
    expect(p.airSwitch().closest('.bones-tray')).not.toBeNull();
    expect(before(board, p.airSwitch())).toBe(true);
    expect(before(board, p.q('.bones-status-dock'))).toBe(true);
    p.airSwitch().click();
    await p.flush();
    expect(before(board, p.q('.bones-you-stack'))).toBe(true);
    expect(p.q('.bones-lean-camera .bones-you-stack')).not.toBeNull();
    expect(p.q('.bones-lean-camera')?.hasAttribute('hidden')).toBe(false);
    // Tab order is DOM order: no positive tabindex anywhere on the page.
    expect(p.root.querySelectorAll('[tabindex]:not([tabindex="-1"]):not([tabindex="0"])').length).toBe(0);
    // The two panels "You" and "Bones shows you" are gone (screens-look Req 2.17).
    expect(p.q('.bones-you-panel')).toBeNull();
    expect(p.q('.bones-demo-panel')).toBeNull();
  });

  it('CSS: the board column is two thirds at 900 px and wider, the full width below it, and nothing can overflow', () => {
    const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const base = /\.bones-main--touch-first\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(base).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/); // one column below 900 px: full width
    const wide = /@media \(min-width: 900px\)\s*\{\s*\.bones-main--touch-first\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    const fr = /minmax\(0,\s*(\d+)fr\)\s*minmax\(0,\s*(\d+)fr\)/.exec(wide);
    expect(fr).not.toBeNull();
    expect(Number(fr?.[1]) / (Number(fr?.[1]) + Number(fr?.[2]))).toBeGreaterThanOrEqual(BOARD_MIN_WIDTH_RATIO - 1e-9);
    expect(css).toMatch(/\.bones-main--touch-first\s*>\s*\*\s*\{[^}]*min-width:\s*0/);
  });

  it('an app without the opt-in keeps the camera-first order (the camera box before the inputs)', () => {
    const css = readFileSync(join(import.meta.dirname, '../skeleton/shell/lessonScreen.ts'), 'utf8');
    expect(css).toMatch(/you\.body\.append\(youStack, statusDock, calibrationHost, heard, stepLine, stepNotice, inputHost/);
  });
});

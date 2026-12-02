// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { interpreter as runInterpreter } from '../apps/run/checker';
import type { RunInterpState } from '../apps/run/checker';
import { nextRowOfState, safeLane } from '../apps/run/game/spawn';
import { MAX_STEP_DT } from '../apps/run/game/constants';
import { mountWork, PLAY_LABEL, READY_TEXT } from '../apps/run/play/work';
import { noticeFor, onAppEvent } from '../apps/run/rules';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import type { Interpreter } from '../skeleton/types/judging';
import type { LessonManifest } from '../skeleton/types/lesson';

// Photo Run inside the real lesson screen (photo-run task 7): the manifest, the Interpreter, the rules and the work view, with a fake window, a fake frame
// scheduler and fake cutting. No camera, no microphone, no network.

/**
 * Time allowed for a test that plays Bones's demo and a whole run frame by frame through the real lesson screen. Level 1 is slower since
 * photo-run-polish (a run takes more frames), and one frame paints the full scene, so a run takes 8 to 14 s alone and more when the whole
 * suite runs in parallel. 60 s keeps that from timing out without hiding a run that never ends (the loops are bounded).
 */
const LONG_TEST_MS = 60000;
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const manifestText = readFileSync(join(process.cwd(), 'apps/run/lesson.json'), 'utf8');

function parsed(): LessonManifest {
  const r = parseManifest(manifestText, { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
}

const bmp = (): ImageBitmap => ({ width: 40, height: 30, close: () => undefined }) as unknown as ImageBitmap;
const fakeWindow = (): Window & typeof globalThis =>
  ({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() }, matchMedia: undefined, Blob }) as unknown as Window & typeof globalThis;

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function mountLesson() {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const frames: ((t: number) => void)[] = [];
  let frameNow = 0;
  let last: RunInterpState = runInterpreter.initial();
  const events: string[] = [];
  const spy: Interpreter<RunInterpState> = {
    ...runInterpreter,
    step: (s, i) => {
      const r = runInterpreter.step(s, i);
      last = r.state;
      for (const e of r.events) events.push(e.type);
      return r;
    },
    resetGesture: (s) => (last = runInterpreter.resetGesture(s)),
  };
  const manifest = parsed();
  const registration: AppRegistration = {
    interpreter: spy as never,
    onAppEvent: (e, item) => onAppEvent(e, item),
    noticeFor: (e, item) => noticeFor(e, item),
    stageArt: { mountWork: (host) => mountWork(host, { setup: { cut: async () => ({ sticker: bmp(), mask: null, record: { usedFallback: false, reason: null, maskCoverage: 0.2 } }), loadScene: async () => bmp() }, reducedMotion: () => false, raf: (cb) => (frames.push(cb), frames.length), caf: () => void (frames.length = 0) }) },
    nonCameraPath: true,
  };
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => frameNow }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: 'run', title: manifest.title, description: manifest.description, manifest, path: '/apps/run/lesson.json' },
    registration,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const frame = (dtMs = 50, times = 1): void => {
    for (let i = 0; i < times; i++) {
      const cb = frames.shift();
      if (!cb) return;
      frameNow += dtMs;
      cb(frameNow);
    }
  };
  const by = (text: string): HTMLButtonElement => [...container.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;
  const itemLine = (): string => container.querySelector('.bones-item-line')?.textContent ?? '';
  const press = (key: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
  const live = (): string => container.querySelector('.run-work [aria-atomic="true"]')?.textContent ?? '';
  const demoLabel = (): HTMLElement => container.querySelector('.run-demo-label') as HTMLElement;
  /** Picks the first scene, lets the three cuts finish, presses Play and lets Bones's demo play out, up to the start overlay. */
  async function toReady(): Promise<void> {
    (container.querySelector('.scene-button') as HTMLButtonElement).click();
    await settle();
    by(PLAY_LABEL).click();
    for (let i = 0; i < 3000 && !demoLabel().hidden; i++) frame();
  }
  /** Starts the run as the overlay says, with a tap in the middle of the road (which moves no lane). */
  function startRun(): void {
    const canvas = container.querySelector('.playfield canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 250, right: 400, bottom: 250, x: 0, y: 0, toJSON: () => ({}) });
    (container.querySelector('.playfield') as HTMLElement).dispatchEvent(new MouseEvent('click', { clientX: 200, clientY: 100, bubbles: true }));
  }
  return { container, frame, by, itemLine, press, settle, toReady, startRun, live, last: () => last, events };
}

describe('Photo Run in the lesson screen (task 7.3, Req 5.1, 5.4, 5.7)', () => {
  it('mounts the app\'s own work area, and not the Skeleton\'s touch canvas, stroke controls or typed answer', () => {
    const t = mountLesson();
    expect(t.container.querySelector('.run-work')).not.toBeNull();
    expect(t.container.querySelector('canvas.bones-touch-canvas')).toBeNull();
    expect(t.by('Done')).toBeUndefined();
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).toBeNull();
    // The manifest's key list is in the Tools tray (minimalChrome), and the road's own hint says the keys under it.
    expect(t.container.querySelector('.bones-key-hints')?.closest('[hidden]')).not.toBeNull();
    expect(t.container.textContent).toContain('Left arrow or A: move one lane left.');
    expect(t.itemLine()).toBe('Now practising: Run 1');
  });

  it('tells the Interpreter its level and seed from the lesson as soon as the item is on the stage', () => {
    const t = mountLesson();
    expect(t.last().level).toBe('L1');
    expect(t.last().goal).toBe(12);
    expect(t.last().run.seed).toBe(11);
  });

  it('runs Bones\'s demo after Play, then waits at the start overlay, and the demo never reaches the Interpreter', async () => {
    const t = mountLesson();
    await t.toReady();
    expect(t.live()).toBe(READY_TEXT);
    expect(t.last().started).toBe(false);
    expect(t.last().run.distance).toBe(0);
    expect(t.last().run.seed).toBe(11);
  }, LONG_TEST_MS); // up to 3000 frames, like the runs below: the default 5 s is too tight when the whole suite runs in parallel

  it('a run with no moves ends with no lives: the lesson gives a mistake with its hint, the item stays, and a key at the end overlay brings the road back', async () => {
    const t = mountLesson();
    await t.toReady();
    t.startRun();
    for (let i = 0; i < 4000 && t.last().outcome === null; i++) t.frame(50);
    expect(t.last().outcome).toEqual({ kind: 'failed', reason: 'lives' });
    expect(t.container.textContent).toContain('You ran out of lives');
    expect(t.itemLine()).toBe('Now practising: Run 1');
    // The generic Try again control is not drawn (minimalChrome, photo-run-polish Req 13); the end overlay says how to go again, and a key does it.
    expect(t.by('Try again')?.closest('[hidden]') ?? null).not.toBeNull();
    expect(t.live()).toContain('Press an arrow key or tap to play again');
    t.press('ArrowLeft');
    expect(t.last().outcome).toBeNull();
    expect(t.last().attempt).toBe(1);
    // The road comes back at the start overlay, ready for the next run (not the demo again).
    expect(t.live()).toBe(READY_TEXT);
    t.frame(50, 5);
    expect(t.last().started).toBe(false);
  }, LONG_TEST_MS);

  it('a run that always takes the safe lane is clean, the item passes and the lesson moves on to the next run', async () => {
    const t = mountLesson();
    await t.toReady();
    t.startRun();
    for (let i = 0; i < 6000 && t.events.length === 0; i++) {
      const row = nextRowOfState(t.last().run);
      const want = row ? safeLane(row) : 0;
      const lane = t.last().run.lane;
      if (want < lane) t.press('ArrowLeft');
      else if (want > lane) t.press('ArrowRight');
      t.frame(50);
    }
    // The clean run passes the item, and the lesson gives the next item a fresh run straight away.
    expect(t.events).toEqual(['run_clean']);
    expect(t.itemLine()).toBe('Now practising: Run 2');
    expect(t.last().run.seed).toBe(23);
    expect(t.last().outcome).toBeNull();
  }, LONG_TEST_MS);

  it('the A and D keys work too, and a held key moves one lane only', async () => {
    const t = mountLesson();
    await t.toReady();
    t.startRun();
    t.frame(50);
    t.press('d');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true, bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true, bubbles: true }));
    t.frame(50);
    expect(t.last().run.lane).toBe(1);
    t.press('a');
    t.press('a');
    t.frame(50);
    expect(t.last().run.lane).toBe(0);
  }, LONG_TEST_MS); // waits for the demo (up to 3000 frames), see above

  it('does not tick the run before the first key or tap, so nothing is lost while the player is still looking', async () => {
    const t = mountLesson();
    await t.toReady();
    t.frame(50, 20);
    expect(t.last().started).toBe(false);
    expect(t.last().run.distance).toBe(0);
    expect(MAX_STEP_DT).toBeGreaterThan(0);
  }, LONG_TEST_MS); // waits for the demo (up to 3000 frames), see above

  it('shows none of the generic parts the game does not use, and the road is the first thing in the work area (T39, photo-run-polish Req 13.2, 13.6)', async () => {
    const t = mountLesson();
    const visible = (e: Element): boolean => !e.closest('[hidden]');
    const check = (): void => {
      expect(t.container.textContent).not.toMatch(/hasn't learned this one yet|No camera needed here/);
      const shown = [...t.container.querySelectorAll('button')].filter(visible).map((b) => b.textContent?.trim());
      for (const label of ['Start', 'Retry', 'Undo', 'Redo', 'Ask', 'Start over', 'Show me', 'Start the run']) expect(shown, label).not.toContain(label);
      for (const label of ['Voice', 'Captions', 'Pause', 'Tools']) expect(shown, label).toContain(label);
    };
    check();
    await t.toReady();
    t.startRun();
    t.frame(50, 3);
    check();
    const stageArea = (t.container.querySelector('.run-work .playfield') as HTMLElement).parentElement?.parentElement as HTMLElement;
    const firstShown = [...stageArea.children].find((c) => visible(c) && !c.classList.contains('run-sr-only') && c.tagName !== 'STYLE');
    expect(firstShown?.querySelector('.playfield') ?? (firstShown?.classList.contains('playfield') ? firstShown : null)).not.toBeNull();
    expect(t.container.querySelector('.bones-you-stack')?.closest('[hidden]')).not.toBeNull();
  }, LONG_TEST_MS);
});

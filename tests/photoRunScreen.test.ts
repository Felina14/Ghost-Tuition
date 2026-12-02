// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { interpreter as runInterpreter } from '../apps/run/checker';
import type { RunInterpState } from '../apps/run/checker';
import { runStageLayout, setupLayout, RUN_ACTION_ROW_PX, SETUP_PLAY_ROW_PX, SETUP_PROMPT_PX, TRAY_W_PX, GAP_PX } from '../apps/run/play/layout';
import { mountWork, PLAY_LABEL } from '../apps/run/play/work';
import { noticeFor, onAppEvent } from '../apps/run/rules';
import { createMotionStore } from '../skeleton/ambient/motion';
import { AMBIENT_GHOST_SIZE_PX } from '../skeleton/constants';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import { leanKeepOut, leanLayout } from '../skeleton/stage/leanLayout';
import type { Rect } from '../skeleton/stage/rect';
import type { LessonManifest } from '../skeleton/types/lesson';

// Felina's browser review after photo-run-polish task 9: (2) the road fits its work area at 1280x720, 1485x812 and a phone, with its button
// row under it; (7) after Play the canvas is mounted with a real, non-zero size that fills the work area; (8) the setup fits with nothing cut;
// (11) the ghosts keep off the title, the work, Bones, his bubble and the bottom controls in every phase. jsdom does no CSS layout, so the
// sizes come from the same pure layout the lesson screen uses (leanLayout) and are set by the code as exact pixel sizes; how it looks is a
// human check (scripts/smoke-run.mjs takes a real browser screenshot).

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const manifest = ((): LessonManifest => {
  const r = parseManifest(readFileSync(join(process.cwd(), 'apps/run/lesson.json'), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();
const bmp = (w = 640, h = 400): ImageBitmap => ({ width: w, height: h, close: () => undefined }) as unknown as ImageBitmap;
const SIZES: readonly (readonly [number, number])[] = [[1280, 720], [1485, 812], [360, 640]];

let mounts: LessonMount[] = [];
beforeEach(() => {
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function mount(vw: number, vh: number) {
  const container = document.createElement('div');
  document.body.append(container);
  const frames: ((t: number) => void)[] = [];
  const ghostFrames: ((t: number) => void)[] = [];
  let now = 0;
  let last: RunInterpState = runInterpreter.initial();
  const win = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, innerWidth: vw, innerHeight: vh, crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() }, matchMedia: undefined, Blob } as unknown as Window & typeof globalThis;
  const registration: AppRegistration = {
    interpreter: { ...runInterpreter, step: (s: RunInterpState, i: never) => { const r = runInterpreter.step(s, i); last = r.state; return r; } } as never,
    onAppEvent: (e, item) => onAppEvent(e, item),
    noticeFor: (e, item) => noticeFor(e, item),
    stageArt: { mountWork: (host) => mountWork(host, { setup: { cut: async () => ({ sticker: bmp(80, 120), mask: null, record: { usedFallback: false, reason: null, maskCoverage: 0.2 } }), loadScene: async () => bmp() }, reducedMotion: () => false, raf: (cb) => (frames.push(cb), frames.length), caf: () => void (frames.length = 0) }) },
    nonCameraPath: true,
  };
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: 'run', title: manifest.title, description: manifest.description, manifest, path: '/apps/run/lesson.json' },
    registration,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
    motion: createMotionStore({ reduced: false }),
    frames: { requestAnimationFrame: (cb) => (ghostFrames.push(cb), ghostFrames.length), cancelAnimationFrame: () => undefined },
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const frame = (dtMs = 50, times = 1): void => {
    for (let i = 0; i < times; i++) {
      const cb = frames.shift();
      if (!cb) return;
      now += dtMs;
      cb(now);
    }
  };
  /** Runs the ghosts for a while (each frame is 100 ms of drift). */
  const drift = (times = 30): void => {
    let t = 0;
    for (let i = 0; i < times; i++) {
      const cb = ghostFrames.shift();
      if (!cb) return;
      t += 100;
      cb(t);
    }
  };
  const by = (text: string): HTMLButtonElement => [...container.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
  const work = (): HTMLElement => container.querySelector('.run-work') as HTMLElement;
  const canvas = (): HTMLCanvasElement => container.querySelector('.run-work .playfield canvas') as HTMLCanvasElement;
  const px = (v: string): number => Number(v.replace('px', ''));
  const tapRoad = (): void => {
    const c = canvas();
    c.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 250, right: 400, bottom: 250, x: 0, y: 0, toJSON: () => ({}) });
    (container.querySelector('.run-work .playfield') as HTMLElement).dispatchEvent(new MouseEvent('click', { clientX: 200, clientY: 100, bubbles: true }));
  };
  return { container, frame, drift, by, settle, work, canvas, px, tapRoad, last: () => last, layout: leanLayout({ vw, vh, airOn: false, minimal: true }) };
}

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('the road fits its work area (Felina 2)', () => {
  it('is the largest 16:10 road that leaves its button row under it, at 1280x720, 1485x812 and a phone, never larger than the room', () => {
    for (const [vw, vh] of SIZES) {
      const { work } = leanLayout({ vw, vh, airOn: false, minimal: true });
      const l = runStageLayout(work.w, work.h);
      expect(l.field.w, `${vw}x${vh}`).toBeGreaterThan(0);
      expect(l.field.w).toBeLessThanOrEqual(work.w);
      expect(l.field.h + RUN_ACTION_ROW_PX).toBeLessThanOrEqual(work.h);
      // It fills the room in one direction: the full width, or the full height above the row.
      expect(Math.max(l.field.w / work.w, (l.field.h + RUN_ACTION_ROW_PX) / work.h)).toBeGreaterThan(0.97);
    }
  });

  it('at 1280x720 the road is 908 by 568 and covers more than 55% of the screen', () => {
    const { work } = leanLayout({ vw: 1280, vh: 720, airOn: false, minimal: true });
    expect(work).toEqual({ x: 16, y: 72, w: 950, h: 632 });
    const l = runStageLayout(work.w, work.h);
    expect(l.field).toEqual({ w: 908, h: 568 });
    expect((l.field.w * l.field.h) / (1280 * 720)).toBeGreaterThan(0.55);
  });

  it('the setup fits at 1280x720 and 1485x812: prompt, photo beside the tray, and the Play row, nothing cut', () => {
    for (const [vw, vh] of SIZES.slice(0, 2)) {
      const { work } = leanLayout({ vw, vh, airOn: false, minimal: true });
      const s = setupLayout(work.w, work.h);
      expect(s.compact).toBe(false);
      expect(SETUP_PROMPT_PX + s.photo.h + SETUP_PLAY_ROW_PX).toBeLessThanOrEqual(work.h);
      expect(s.photo.w + GAP_PX + TRAY_W_PX).toBeLessThanOrEqual(work.w);
      // Three stickers stacked in the tray (64 px each with 8 px padding and gaps) fit beside the photo.
      expect(3 * (64 + 16) + 2 * 8).toBeLessThanOrEqual(work.h - SETUP_PROMPT_PX - SETUP_PLAY_ROW_PX);
      // Four scene cards in one row, picture plus title and description, fit above the Play row.
      expect(SETUP_PROMPT_PX + s.thumbH + 96).toBeLessThanOrEqual(work.h - SETUP_PLAY_ROW_PX);
    }
  });
});

describe('after Play the game is on screen (Felina 7)', () => {
  for (const [vw, vh] of SIZES) {
    it(`mounts the canvas with a non-zero size that fills the work area, at ${vw}x${vh}`, async () => {
      const t = mount(vw, vh);
      // The work area is told its room: exactly the lean work slot.
      expect(t.px(t.work().style.width)).toBe(Math.floor(t.layout.work.w));
      expect(t.px(t.work().style.height)).toBe(Math.floor(t.layout.work.h));
      (t.container.querySelector('.scene-button') as HTMLButtonElement).click();
      await t.settle();
      t.by(PLAY_LABEL).click();
      const c = t.canvas();
      expect(c).not.toBeNull();
      expect(c.closest('[hidden]')).toBeNull();
      const want = runStageLayout(t.layout.work.w, t.layout.work.h).field;
      expect(t.px(c.style.width)).toBe(want.w);
      expect(t.px(c.style.height)).toBe(want.h);
      expect(want.w * want.h).toBeGreaterThan(0);
      // The drawing buffer follows the same size, so the road is really drawn at that size.
      t.frame(50);
      expect(c.width).toBeGreaterThan(0);
      expect(c.height).toBeGreaterThan(0);
      expect(c.width / c.height).toBeCloseTo(16 / 10, 1);
    }, 20000);
  }

  it('shows the key hint once at most: the line under the road is for screen readers, the keys are in the Tools tray', async () => {
    const t = mount(1280, 720);
    (t.container.querySelector('.scene-button') as HTMLButtonElement).click();
    await t.settle();
    t.by(PLAY_LABEL).click();
    const hint = t.container.querySelector('.playfield-hint') as HTMLElement;
    expect(hint.classList.contains('playfield-hint--sr')).toBe(true);
    const keyList = t.container.querySelector('.bones-key-hints') as HTMLElement;
    expect(keyList.closest('[hidden]')).not.toBeNull();
  });
});

describe('one Bones, one bubble, one Tools button, no grey box (Felina 3, 9, 10)', () => {
  it('has no placeholder text, no coach canvas, one Bones figure, one bubble, and one Tools button on every setup and run screen', async () => {
    const t = mount(1280, 720);
    const check = (): void => {
      const visible = (e: Element): boolean => e.closest('[hidden]') === null;
      expect(t.container.textContent).not.toMatch(/hasn't learned this one yet|record it in Author Mode|No camera needed here/);
      expect([...t.container.querySelectorAll('.bones-demo-canvas')].filter(visible)).toHaveLength(0);
      expect([...t.container.querySelectorAll('.bones-bubble')].filter(visible)).toHaveLength(1);
      expect([...t.container.querySelectorAll('.bones-bubble-head svg, .bones-bubble-head img')]).toHaveLength(0);
      expect([...t.container.querySelectorAll('button')].filter((b) => visible(b) && b.textContent?.trim() === 'Tools')).toHaveLength(1);
      const primaries = [...t.container.querySelectorAll('button.primary, .bones-btn--primary')].filter(visible);
      expect(primaries.length).toBeLessThanOrEqual(1);
    };
    check();
    (t.container.querySelector('.scene-button') as HTMLButtonElement).click();
    await t.settle();
    check();
    t.by(PLAY_LABEL).click();
    check();
  }, 20000);
});

describe('the ghosts keep off the title, the work, Bones, his bubble and the bottom controls in every phase (Felina 11)', () => {
  it('the lean keep-out list has the bar, the work, Bones, the bubble and the action row', () => {
    const l = leanLayout({ vw: 1280, vh: 720, airOn: false, minimal: true });
    const rects = leanKeepOut(l, { tray: false, dialog: false, vw: 1280, vh: 720 });
    for (const r of [l.bar, l.work, l.teacher, l.bubble, l.action]) expect(rects).toContainEqual(r);
  });

  it('no visible ghost overlaps a kept-off rectangle in the picker, the sticker setup, the run and the end', async () => {
    const t = mount(1280, 720);
    const kept = [t.layout.bar, t.layout.work, t.layout.teacher, t.layout.bubble, t.layout.action];
    const ghostsClear = (phase: string): void => {
      t.drift(40);
      const ghosts = [...t.container.ownerDocument.querySelectorAll<HTMLElement>('.bones-ambient-ghost')].filter((g) => g.style.display !== 'none');
      expect(ghosts.length, phase).toBeGreaterThan(0);
      for (const g of ghosts) {
        const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(g.style.transform);
        expect(m, phase).not.toBeNull();
        const box: Rect = { x: Number(m?.[1]), y: Number(m?.[2]), w: AMBIENT_GHOST_SIZE_PX, h: AMBIENT_GHOST_SIZE_PX };
        for (const r of kept) expect(overlaps(box, r), `${phase}: ghost at ${box.x},${box.y} over ${JSON.stringify(r)}`).toBe(false);
      }
    };
    ghostsClear('picker');
    (t.container.querySelector('.scene-button') as HTMLButtonElement).click();
    await t.settle();
    ghostsClear('sticker setup');
    t.by(PLAY_LABEL).click();
    for (let i = 0; i < 3000 && !(t.container.querySelector('.run-demo-label') as HTMLElement).hidden; i++) t.frame();
    t.tapRoad();
    t.frame(50, 40);
    ghostsClear('run');
    for (let i = 0; i < 8000 && t.last().outcome === null; i++) t.frame(50);
    expect(t.last().outcome).not.toBeNull();
    ghostsClear('end');
  }, 60000);
});

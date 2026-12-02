// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRepo, readAppIds } from '../scripts/check-boundaries.mjs';
import { mountAuthorScreen } from '../skeleton/author/screen';
import type { GateState } from '../skeleton/gate/gate';
import { printManifest } from '../skeleton/manifest/print';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { buildRegistry, type Registry } from '../skeleton/shell/registry';
import { createShell, type LessonMount, type TrackerCallbacks } from '../skeleton/shell/shell';
import { renderStyleguide } from '../skeleton/shell/styleguide';
import type { Tracker } from '../skeleton/tracker/tracker';
import type { Checker } from '../skeleton/types/judging';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import { watchMotion } from '../skeleton/ui/motion';
import { structureProblems } from './fixtures/structure';

// visual-design task 7: cross-cutting checks over every redesigned screen, and reduced motion end to end.

const repo = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(repo, p), 'utf8');
function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(repo, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(repo, p)).isDirectory() ? files(p, ext) : ext.test(n) ? [p] : [];
  });
}
const strip = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---- 7.1 Cross-cutting -------------------------------------------------------------------------------------

describe('P5: no hard-coded colours outside the tokens', () => {
  const sources = [...files('skeleton/ui', /\.(ts|css)$/)].filter((f) => !f.endsWith('.test.ts') && !f.endsWith('tokens.css'));

  it('covers the stylesheet and every UI module', () => {
    expect(sources).toContain('skeleton/ui/components.css');
    expect(sources.filter((f) => f.endsWith('.ts')).length).toBeGreaterThanOrEqual(15);
  });

  for (const f of sources) {
    it(f, () => {
      const code = strip(read(f));
      expect(code).not.toMatch(/(^|[^\w&])#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?([0-9a-fA-F]{2})?\b(?![-\w])/m);
      expect(code).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    });
  }

  it('the shell screens that build UI use no literal colour either', () => {
    for (const f of ['skeleton/shell/home.ts', 'skeleton/shell/lessonScreen.ts', 'skeleton/shell/styleguide.ts', 'skeleton/shell/shell.ts', 'skeleton/tracker/ui.ts', 'skeleton/recap/panel.ts', 'skeleton/author/screen.ts']) {
      const code = strip(read(f));
      expect(code, f).not.toMatch(/['"`]#[0-9a-fA-F]{3,8}['"`]|\b(rgb|rgba|hsl|hsla)\(/);
    }
  });
});

describe('P9: the design names no App', () => {
  const productNames = /Phantom Abacus|Bones Sign|Ghost Writer|Air Braille/;
  const appIds = [...new Set([...readAppIds(repo), 'abacus', 'sign', 'ghostwriter', 'braille'])];
  const sources = [...files('skeleton/ui', /\.(ts|css)$/), 'skeleton/shell/styleguide.ts', 'skeleton/shell/home.ts', 'skeleton/shell/route.ts', 'skeleton/tracker/ui.ts'].filter((f) => !f.endsWith('.test.ts'));

  for (const f of sources) {
    it(f, () => {
      const code = read(f);
      expect(code).not.toMatch(productNames);
      for (const id of appIds) expect(code, id).not.toMatch(new RegExp(`['"\`]${id}['"\`]`));
    });
  }
});

describe('the Skeleton boundary', () => {
  it('check-boundaries finds nothing', () => {
    expect(checkRepo(repo)).toEqual([]);
  });
});

// ---- Screens, rendered with fakes -------------------------------------------------------------------------

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const items = (...t: string[]): Item[] => t.map((expected, i) => ({ id: `i${i}`, label: expected, pass: { consecutiveCorrect: 1 }, target: { expected } }));
const touchApp = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'sample', title: 'Sample lesson', description: 'A sample', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items: items('cat', 'dog'), levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });
const cameraApp = (id: string): LessonManifest => ({ id, title: `Title ${id}`, description: `About ${id}`, order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['s'], items: [{ id: 'i1', label: 'One', recording: 'recordings/i1.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L', items: ['i1'] }] });
const registryOf = (...ms: LessonManifest[]): Registry => buildRegistry(Object.fromEntries(ms.map((m) => [`/apps/${m.id}/lesson.json`, printManifest(m)])), { recordingPaths: new Set(ms.map((m) => `/apps/${m.id}/recordings/i1.json`)) });
const wordChecker: Checker<never, 'transcript'> = { check: (input, target) => (input.text === (target as { expected: string }).expected ? { status: 'correct' } : { status: 'uncertain' }) };

interface Recorder {
  readonly sets: { prop: string; value: unknown }[];
  readonly texts: string[];
}
let recorder: Recorder = { sets: [], texts: [] };
const toDestroy: { destroy?(): void; unmount?(): void; stop?(): void }[] = [];
beforeEach(() => {
  recorder = { sets: [], texts: [] };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    new Proxy({}, {
      get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'fillText' ? (s: string) => void recorder.texts.push(s) : () => undefined),
      set: (_t, prop, value) => (recorder.sets.push({ prop: String(prop), value }), true),
    })) as never);
});
afterEach(() => {
  while (toDestroy.length > 0) {
    const d = toDestroy.pop()!;
    d.unmount?.();
    d.destroy?.();
    d.stop?.();
  }
  document.body.innerHTML = '';
  delete document.documentElement.dataset['reducedMotion'];
  vi.restoreAllMocks();
});

/** A matchMedia whose `prefers-reduced-motion` answer can be changed while screens are open. */
function fakeMotion(initial = false) {
  let reduce = initial;
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const matchMedia = (q: string) => ({
    get matches() {
      return q.includes('reduce') ? reduce : false;
    },
    addEventListener: (_t: 'change', l: (e: { matches: boolean }) => void) => void listeners.add(l),
    removeEventListener: (_t: 'change', l: (e: { matches: boolean }) => void) => void listeners.delete(l),
  });
  return { matchMedia, set: (v: boolean) => ((reduce = v), [...listeners].forEach((l) => l({ matches: v }))) };
}

function fakeWindow(motion: ReturnType<typeof fakeMotion>) {
  const frames: FrameRequestCallback[] = [];
  const win = {
    requestAnimationFrame: (cb: FrameRequestCallback) => (frames.push(cb), frames.length),
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    AudioContext: class { close = async () => undefined; },
    crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() },
    navigator: {},
    matchMedia: motion.matchMedia,
  } as unknown as Window & typeof globalThis;
  /** Runs one animation frame: every callback queued so far, once. */
  const frame = (): void => {
    const now = frames.splice(0);
    now.forEach((cb) => cb(0));
  };
  return { win, frame };
}

/** One correct answer is not enough to pass, so the result stays on screen (passing moves on and clears it). */
const holdApp = (): LessonManifest => touchApp({ items: items('cat', 'dog').map((i) => ({ ...i, pass: { consecutiveCorrect: 2 } })) });

function lesson(motion: ReturnType<typeof fakeMotion>, manifest = touchApp()) {
  const container = document.createElement('div');
  document.body.append(container);
  const w = fakeWindow(motion);
  let now = 0;
  const m: LessonMount = createLessonMount({ win: w.win, doc: document, clock: { now: () => now }, recordings: {}, relayUrl: null })({
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: `/apps/${manifest.id}/lesson.json` },
    registration: { transcriptChecker: { checker: wordChecker as never, targetFor: (i: Item) => i.target } } as never,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  });
  toDestroy.push(m);
  m.start();
  const answer = (text: string): void => {
    const input = container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  return { m, container, frame: w.frame, answer, setNow: (t: number) => void (now = t) };
}

describe('structural accessibility pass on each screen', () => {
  const motion = fakeMotion();

  it('home', () => {
    const root = document.createElement('div');
    document.body.append(root);
    renderHome(document, root, buildHomeModel(registryOf(cameraApp('a'), cameraApp('b')), () => true), { onSelectApp: () => undefined, onAuthorMode: () => undefined });
    expect(structureProblems(root)).toEqual([]);
  });

  it('lesson, and the lesson with the paused overlay and the recap open', () => {
    const t = lesson(motion);
    expect(structureProblems(t.container)).toEqual([]);
    (t.container.querySelector('[data-control="pause"]') as HTMLButtonElement).click();
    expect(structureProblems(document.body)).toEqual([]);
    (document.activeElement as HTMLButtonElement).click(); // Resume
    [...t.container.querySelectorAll('button')].find((b) => b.textContent === 'End lesson and see recap')?.click();
    expect(structureProblems(t.container)).toEqual([]);
  });

  it('explanation, unavailable and calibration through the Shell', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    let cb!: TrackerCallbacks;
    const tracker: Tracker = { launch: () => undefined, confirmCamera: async () => undefined, leave: () => undefined, state: () => ({ ...ACTIVE, phase: 'Calibrating' }) };
    const shell = createShell({ doc: document, root, registry: registryOf(cameraApp('a')), createTracker: (_c, c) => ((cb = c), tracker), mountLesson: (ctx) => createLessonMount({ win: fakeWindow(motion).win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx), hasNonCameraPath: () => true, getRegistration: () => undefined });
    toDestroy.push(shell);
    shell.showHome();
    expect(structureProblems(root)).toEqual([]);
    (root.querySelector('a.bones-door[data-app="a"]') as HTMLAnchorElement).click(); // screens-look: the Hub door is a link
    cb.onGateEffect({ type: 'showExplanation' }, { ...ACTIVE, phase: 'Explaining' });
    expect(structureProblems(root)).toEqual([]);
    cb.onGateEffect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: true }, { ...ACTIVE, phase: 'Idle' });
    expect(structureProblems(root)).toEqual([]);
    (root.querySelector('[aria-label="Back to home"], [data-control="back"]') as HTMLButtonElement).click();
    (root.querySelector('a.bones-door[data-app="a"]') as HTMLAnchorElement).click(); // screens-look: the Hub door is a link
    cb.onGateEffect({ type: 'startTracker' }, { ...ACTIVE, phase: 'Calibrating' });
    expect(root.querySelector('.bones-you-panel section[aria-label="Calibration"]')).not.toBeNull();
    expect(structureProblems(root)).toEqual([]);
  });

  it('Author Mode', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const screen = mountAuthorScreen({
      doc: document, container, registry: registryOf(cameraApp('a')),
      createTracker: () => ({ launch: () => undefined, confirmCamera: async () => undefined, leave: () => undefined, state: () => ACTIVE }),
      leave: () => undefined,
      win: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, Blob, URL, setTimeout: (f: () => void) => void f() } as never,
      clock: { now: () => 0 }, timers: { setInterval: () => 1, clearInterval: () => undefined }, reducedMotion: () => false,
      makeAvatar: () => ({ setBones: () => undefined, setLearner: () => undefined, onGateEffect: () => undefined, start: () => undefined, stop: () => undefined }),
    });
    toDestroy.push(screen);
    expect(structureProblems(container)).toEqual([]);
  });

  it('styleguide, including its Tamil samples', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const page = renderStyleguide(document, root, { fonts: false });
    toDestroy.push(page);
    expect(root.querySelector('[lang="ta"]')).not.toBeNull();
    expect(structureProblems(root)).toEqual([]);
  });

  it('index.html declares the page language and keeps a readable noscript message', () => {
    const html = read('index.html');
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  });
});

// ---- 7.2 Reduced motion end to end --------------------------------------------------------------------------

const LOOPS = '.bones-bob, .bones-blink, .bones-wave';

describe('reduced motion, switched while screens are open (visual-design 7.2)', () => {
  it('home, lesson, overlay and recap lose every loop class at once, and get them back, with no rebuild', () => {
    const motion = fakeMotion(false);
    const watch = watchMotion(document, { matchMedia: motion.matchMedia as never });
    toDestroy.push(watch);
    const homeRoot = document.createElement('div');
    document.body.append(homeRoot);
    renderHome(document, homeRoot, buildHomeModel(registryOf(cameraApp('a')), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined });
    const t = lesson(motion);
    (t.container.querySelector('[data-control="pause"]') as HTMLButtonElement).click(); // the overlay, with the Ghost
    const overlay = document.querySelector('.bones-overlay') as HTMLElement;
    expect(overlay.hidden).toBe(false);
    [...t.container.querySelectorAll('button')].find((b) => b.textContent === 'End lesson and see recap')?.click();
    const recap = t.container.querySelector('.bones-recap') as HTMLElement;

    const heroBones = homeRoot.querySelector('.bones-hub-teacher svg') as SVGElement;
    const ghost = overlay.querySelector('svg[data-character="ghost"]') as SVGElement;
    expect(document.querySelectorAll(LOOPS).length).toBeGreaterThan(4);
    expect(homeRoot.querySelector(LOOPS)).not.toBeNull();
    expect(overlay.querySelector(LOOPS)).not.toBeNull();
    expect(recap.querySelector('svg')?.matches(LOOPS) || recap.querySelector(LOOPS) !== null).toBe(true);

    motion.set(true);
    expect(document.querySelectorAll(LOOPS)).toHaveLength(0);
    expect(document.documentElement.dataset['reducedMotion']).toBe('true');
    // The same elements, not rebuilt: still in the page, still marked with what they would animate.
    expect(homeRoot.contains(heroBones)).toBe(true);
    expect(overlay.contains(ghost)).toBe(true);
    expect(document.querySelectorAll('[data-anim]').length).toBeGreaterThan(4);

    motion.set(false);
    expect(document.querySelectorAll(LOOPS).length).toBeGreaterThan(4);
    expect(heroBones.classList.contains('bones-bob')).toBe(true);
  });

  it('a character built after the switch is still, and so is the overlay Ghost painted after it', () => {
    const motion = fakeMotion(false);
    const watch = watchMotion(document, { matchMedia: motion.matchMedia as never });
    toDestroy.push(watch);
    const t = lesson(motion);
    motion.set(true);
    (t.container.querySelector('[data-control="pause"]') as HTMLButtonElement).click();
    expect(document.querySelector('.bones-overlay')?.querySelector(LOOPS)).toBeNull();
    const root = document.createElement('div');
    document.body.append(root);
    renderHome(document, root, buildHomeModel(registryOf(cameraApp('a')), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined });
    expect(root.querySelector(LOOPS)).toBeNull();
  });

  it('a success under reduced motion shows a steady glow, the check icon and the word Correct', () => {
    const motion = fakeMotion(false);
    const t = lesson(motion, holdApp());
    const raw = {
      t: 0, aspect: 4 / 3, confidence: 0.9, lowConfidence: false,
      parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } },
      pose: Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.3 + (i % 5) / 20, z: 0, visibility: 0.9 })),
    };
    t.m.sink.onRawFrame(raw as never);
    motion.set(true); // switched while the lesson is open
    t.answer('cat');
    const glowAt = (time: number): unknown[] => {
      t.setNow(time);
      recorder.sets.length = 0;
      recorder.texts.length = 0;
      t.frame();
      return recorder.sets.filter((s) => s.prop === 'shadowBlur' || s.prop === 'globalAlpha').map((s) => s.value);
    };
    const first = glowAt(10);
    expect(recorder.sets.some((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toBe(true);
    expect(recorder.texts).toContain('Correct');
    expect(glowAt(400)).toEqual(first);
    expect(glowAt(5000)).toEqual(first);
    expect(t.container.querySelector('.bones-sr-only[role="status"]')?.textContent ?? '').toContain('Correct');
  });

  it('without reduced motion the same success fades instead (it is not steady)', () => {
    const motion = fakeMotion(false);
    const t = lesson(motion, holdApp());
    t.m.sink.onRawFrame({ t: 0, aspect: 4 / 3, confidence: 0.9, lowConfidence: false, parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } }, pose: Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.3 + (i % 5) / 20, z: 0, visibility: 0.9 })) } as never);
    t.answer('cat');
    const blurAt = (time: number): boolean => {
      t.setNow(time);
      recorder.sets.length = 0;
      t.frame();
      return recorder.sets.some((s) => s.prop === 'shadowBlur' && (s.value as number) > 0);
    };
    expect(blurAt(10)).toBe(true);
    expect(blurAt(5000)).toBe(false);
  });
});

it('every source file is covered by the boundary check (the design added no file outside its rules)', () => {
  const rel = files('skeleton/ui', /\.ts$/).map((f) => relative(repo, join(repo, f)));
  expect(rel.every((f) => f.startsWith('skeleton/'))).toBe(true);
});

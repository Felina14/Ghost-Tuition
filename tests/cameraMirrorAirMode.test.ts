// @vitest-environment jsdom
// camera-mirror-fix, task 1.7 (bug 6, P-M15, P-M16): the abacus page should start with the board and the keys and the camera off, with an "Air mode (beta)"
// switch. It lives in the host `tests/` folder because it mounts the real registered abacus App and reads Skeleton internals.
// Expected failures until tasks 6.2 to 6.4. Each fails for its own behavioural reason, named above it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import type { ContextInput } from '../apps/abacus/types';
import type { GateEffect, GateState } from '../skeleton/gate/gate';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell, type LessonMount, type LessonMountContext, type TrackerCallbacks } from '../skeleton/shell/shell';
import type { Tracker } from '../skeleton/tracker/tracker';
import type { Interpreter, JsonObject } from '../skeleton/types/judging';
import type { LessonManifest } from '../skeleton/types/lesson';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const abacus = (): LessonManifest => {
  const registry = discoverRegistry();
  const app = registry.apps.find((a) => a.manifest.id === 'abacus');
  if (!app) throw new Error('the real abacus lesson did not load');
  return app.manifest;
};

/** A fake media-devices object that counts camera requests. The page must make none before the learner turns Air mode on. */
let cameraRequests = 0;
let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  cameraRequests = 0;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => (cameraRequests++, {} as MediaStream) } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function withContext(base: Interpreter<unknown>, m: LessonManifest): Interpreter<unknown> {
  const first = m.items[0] as { id: string; target?: JsonObject };
  const ctx: ContextInput = { kind: 'context', t: 0, itemId: first.id, target: first.target as JsonObject, supportLevel: m.supportLevels[0] as ContextInput['supportLevel'], reason: 'start' };
  return { ...base, initial: () => base.step(base.initial(), ctx as never).state };
}

/** The abacus lesson screen as the page opens it, on the path that needs no camera (so no stream and no tracker exist). */
function mountPage() {
  const m = abacus();
  const reg = getAppRegistration('abacus');
  if (!reg?.interpreter) throw new Error('abacus is not registered');
  const registration = { ...reg, interpreter: withContext(reg.interpreter as Interpreter<unknown>, m) };
  const win = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, AudioContext: class { close = async () => undefined; }, crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() }, navigator, matchMedia: undefined } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const ctx = { app: { id: m.id, title: m.title, description: m.description, manifest: m, path: '/apps/abacus/lesson.json' }, registration: registration as never, camera: false, container, gateState: () => ACTIVE, newSession: () => undefined } as LessonMountContext;
  const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
  mounts.push(mounted);
  mounted.start();
  return { container, q: <T extends Element>(sel: string): T | null => container.querySelector(sel) as T | null };
}

describe('camera-mirror-fix: the abacus page starts with touch and keys, camera off', () => {
  // repro of camera-mirror-fix 1.14 (P-M15): starting the app from the hub launches the camera path today, whatever the learner wants.
  it.fails('starting the app from the hub opens no camera path (no tracker, no camera request)', () => {
    const root = document.createElement('div');
    document.body.append(root);
    roots.push(root);
    const log = { launched: 0, mounts: [] as LessonMountContext[] };
    let cb!: TrackerCallbacks;
    const gate = (): GateState => ({ phase: 'Calibrating', required: [], nonCameraPath: false, lowSince: null, holdSince: null });
    const tracker: Tracker = { launch: () => void log.launched++, confirmCamera: async () => undefined, leave: () => undefined, state: gate, setRequiredHands: () => undefined };
    const effects: GateEffect[] = [];
    const mountLesson = (ctx: LessonMountContext): LessonMount => {
      log.mounts.push(ctx);
      return { sink: { onDeliver: () => undefined, onGateEffect: (e) => void effects.push(e), onRawFrame: () => undefined }, start: () => undefined, unmount: () => undefined };
    };
    const shell = createShell({ doc: document, root, registry: discoverRegistry(), createTracker: (_c, callbacks) => ((cb = callbacks), tracker), mountLesson, hasNonCameraPath: () => true, getRegistration: getAppRegistration });
    shell.showHome();
    void cb;
    const start = [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').startsWith('Start Phantom Abacus'));
    expect(start, 'the hub has a start button for the abacus').toBeDefined();
    start?.click();
    expect(cameraRequests).toBe(0);
    expect(log.launched).toBe(0);
  });

  // repro of camera-mirror-fix 1.13 (P-M16): the board is below the camera block in the page today.
  it.fails('the board comes before the camera block in the page', () => {
    const t = mountPage();
    const board = t.q<HTMLElement>('.bones-you-panel figure.bones-board');
    const camera = t.q<HTMLElement>('.bones-you-stack');
    expect(board).not.toBeNull();
    expect(camera).not.toBeNull();
    expect((board as Node).compareDocumentPosition(camera as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // repro of camera-mirror-fix 1.14 (P-M15): there is no Air mode switch today.
  it.fails('has an "Air mode (beta)" switch, off', () => {
    const t = mountPage();
    const sw = t.q<HTMLElement>('[role="switch"][aria-label="Air mode (beta)"], [role="switch"]');
    expect(sw).not.toBeNull();
    expect(sw?.getAttribute('aria-checked')).toBe('false');
    expect((sw?.getAttribute('aria-label') ?? sw?.textContent ?? '')).toContain('Air mode (beta)');
  });
});

// @vitest-environment jsdom
// Practice-test mode is invisible unless the address has test=1 (app-ghostwriter Req 15.1, 15.2; task 11.2). The real lesson, the App's real
// Checkers, no camera, no network. Host-level test because it mounts the Skeleton's lesson screen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/ghostwriter/index';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import { printManifest } from '../skeleton/manifest/print';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { buildRegistry } from '../skeleton/shell/registry';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import type { LessonManifest } from '../skeleton/types/lesson';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const REAL: LessonManifest = (() => {
  const r = parseManifest(readFileSync(join(import.meta.dirname, '../apps/ghostwriter/lesson.json'), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function fakeWindow(search: string | undefined) {
  return {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    crypto: { randomUUID: () => 'id' },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
    matchMedia: undefined,
    ...(search !== undefined ? { location: { search } } : {}),
  } as unknown as Window & typeof globalThis;
}

function mount(search: string | undefined) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win: fakeWindow(search), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: REAL.id, title: REAL.title, description: REAL.description, manifest: REAL, path: '/apps/ghostwriter/lesson.json' },
    registration: getAppRegistration('ghostwriter') as never,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  return container;
}

describe('the practice panel with the real Ghost Writer lesson', () => {
  it('names nothing about practice-test mode for any address except one with test=1', () => {
    for (const search of [undefined, '', '?', '?test=0', '?test=', '?Test=1', '?x=test=1', '?test=true']) {
      const c = mount(search);
      expect(c.querySelector('.bones-practice'), String(search)).toBeNull();
      const text = (c.textContent ?? '').toLowerCase();
      for (const word of ['practice test', 'download csv', 'download json', 'clear log', 'test=1']) expect(text, `${String(search)} ${word}`).not.toContain(word);
      expect(c.querySelector('[href*="test=1"]')).toBeNull();
    }
  });

  it('shows the panel with its tally and three controls with test=1', () => {
    const c = mount('?test=1');
    const region = c.querySelector('.bones-practice') as HTMLElement;
    expect(region).not.toBeNull();
    expect(region.querySelector('[role="status"]')?.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
    expect([...region.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download CSV', 'Download JSON', 'Clear log']);
  });

  it('is not named on the Home screen, which has no address-dependent text or link', () => {
    const reg = buildRegistry({ '/apps/ghostwriter/lesson.json': printManifest({ ...REAL, hidden: false }) }, { recordingPaths: new Set() });
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    renderHome(document, root, buildHomeModel(reg, () => true), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
    const text = (root.textContent ?? '').toLowerCase();
    for (const word of ['practice test', 'download csv', 'clear log', 'test=1']) expect(text).not.toContain(word);
    expect(root.innerHTML).not.toContain('test=1');
    expect(root.textContent).toContain('Ghost Writer');
  });
});

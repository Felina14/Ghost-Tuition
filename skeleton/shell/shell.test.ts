// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { holdInterpreter } from '../../tests/fixtures/holdInterpreter';
import * as api from '../index';
import { printManifest } from '../manifest/print';
import type { LessonManifest } from '../types/lesson';
import { getAppRegistration, registerApp } from './appRegistry';
import { buildHomeModel, NO_APPS_MESSAGE, PRACTICE_NOTICE, renderHome } from './home';
import { buildRegistry, type Registry } from './registry';
import { createShell, type LessonMount, type LessonMountContext } from './shell';

function manifest(id: string, over: Partial<LessonManifest> = {}): LessonManifest {
  return {
    id, title: `Title ${id}`, description: `About ${id}`, order: 1, supportLevels: ['full', 'none'],
    items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...over,
  };
}
const registryOf = (...ms: LessonManifest[]): Registry => buildRegistry(Object.fromEntries(ms.map((m) => [`/apps/${m.id}/lesson.json`, printManifest(m)])));
const brokenRegistry = (): Registry => buildRegistry({ '/apps/ok/lesson.json': printManifest(manifest('ok')), '/apps/bad/lesson.json': '{ nope', '/apps/worse/lesson.json': JSON.stringify({ id: 'x' }) });

function page(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  return document.getElementById('app') as HTMLElement;
}

describe('home screen (screens-look: two doors, the title, one line and an About link)', () => {
  it('empty registry: the "no apps found" message in the line, the notice in the About sheet, and no Author door', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf()), { onSelectApp: vi.fn() });
    expect(root.querySelector('.bones-hub-line')?.textContent).toBe(NO_APPS_MESSAGE);
    expect(root.querySelector('dialog.bones-sheet')?.textContent).toContain(PRACTICE_NOTICE);
    expect(root.querySelector('dialog.bones-sheet')?.textContent).toContain('not a replacement for teachers');
    expect(root.querySelectorAll('a.bones-door')).toHaveLength(0);
    expect(root.querySelector('.bones-problem-list')).toBeNull();
    expect(root.textContent).not.toContain('Make your own lesson');
  });

  it('lists each App as a door named by its title, in registry order, and a click opens it', () => {
    const root = page();
    const onSelectApp = vi.fn();
    const reg = registryOf(manifest('b', { order: 2 }), manifest('a', { order: 1 }));
    renderHome(document, root, buildHomeModel(reg), { onSelectApp });
    const doors = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')];
    expect(doors.map((d) => d.textContent)).toEqual(['Title a', 'Title b']);
    expect(doors.map((d) => d.getAttribute('href'))).toEqual(['#/a', '#/b']);
    expect(root.textContent).not.toContain(NO_APPS_MESSAGE);
    doors[0]?.click();
    doors[1]?.click();
    expect(onSelectApp.mock.calls).toEqual([['a'], ['b']]);
  });

  it('parse errors never show on the Hub: in a development build they are listed in the About sheet, and the valid Apps still have doors', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry()), { onSelectApp: vi.fn() });
    const sheet = root.querySelector('dialog.bones-sheet') as HTMLElement;
    const entries = [...sheet.querySelectorAll('.bones-problem-list > li')];
    expect(entries.map((e) => e.querySelector('strong')?.textContent)).toEqual(['bad', 'worse']);
    expect(entries[0]?.textContent).toContain('Malformed JSON');
    expect(entries[1]?.textContent).toMatch(/title: .*non-empty string/);
    expect([...root.querySelectorAll('a.bones-door')].map((d) => d.textContent)).toEqual(['Title ok']);
  });

  it('every control is a native link or button with a name, in reading order, with no positive tabindex', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry()), { onSelectApp: vi.fn() });
    for (const b of root.querySelectorAll('button')) {
      expect(b.type).toBe('button');
      expect((b.getAttribute('aria-label') ?? b.textContent ?? '').length).toBeGreaterThan(0);
    }
    expect(root.querySelectorAll('[tabindex]:not([tabindex="-1"]), [role="button"]').length).toBe(0);
    expect(document.activeElement?.id).toBe('bones-home-title'); // focus starts at the top of the page
  });

  it('keyboard: the doors are links (Enter opens them), then the About button; Tab order equals DOM order', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf(manifest('a'))), { onSelectApp: vi.fn() });
    const focusable = [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')].filter((e) => e.closest('dialog') === null);
    expect(focusable.map((e) => e.tagName)).toEqual(['H1', 'BUTTON', 'A', 'BUTTON', 'BUTTON', 'BUTTON']);
    // home-alive: Bones' button first, then the doors, then the bell, then the sound toggle, then About.
    expect(focusable[1]?.getAttribute('aria-label')).toBe('Bones, activate for a trick');
    expect(focusable[2]?.textContent).toBe('Title a');
    expect(focusable[3]?.getAttribute('aria-label')).toBe('Ring the bell');
    expect(focusable[4]?.getAttribute('aria-label') ?? focusable[4]?.textContent).toContain('Sound');
    expect(focusable[5]?.textContent).toBe('About');
  });
});

// ---- Shell flow: a door opens the lesson at once (lean-skeleton: no camera, no permission, no calibration) ----

function shellHarness(reg: Registry = registryOf(manifest('a'))) {
  const root = page();
  const log = { mounts: [] as LessonMountContext[], started: 0, unmounted: 0 };
  const mountLesson = (ctx: LessonMountContext): LessonMount => {
    log.mounts.push(ctx);
    return { start: () => void log.started++, unmount: () => void log.unmounted++ };
  };
  const shell = createShell({ doc: document, root, registry: reg, mountLesson, getRegistration: () => undefined });
  shell.showHome();
  const open = (title: string): void => {
    const door = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')].find((d) => d.textContent === title);
    if (!door) throw new Error(`no door "${title}"`);
    door.click();
  };
  return { shell, root, log, open };
}

describe('Shell flow (lean-skeleton Req 1.2, 1.3)', () => {
  it('a door mounts and starts the lesson at once, Active, with no camera words and no calibration', () => {
    const h = shellHarness();
    h.open('Title a');
    expect(h.log.mounts).toHaveLength(1);
    expect(h.log.mounts[0]!.gateState().phase).toBe('Active');
    expect(h.log.started).toBe(1);
    expect(h.shell.view()).toBe('lesson');
    expect(h.root.textContent).not.toMatch(/camera/i);
    expect(h.root.querySelector('section[aria-label="Calibration"]')).toBeNull();
    expect(h.root.querySelector('header [data-control="back"]')?.textContent).toBe('Back to home');
  });

  it('"Practise again" restarts the same App, and Back to home unmounts the lesson', () => {
    const h = shellHarness();
    h.open('Title a');
    h.log.mounts[0]!.newSession();
    expect(h.log.mounts).toHaveLength(2);
    expect(h.log.unmounted).toBe(1);
    (h.root.querySelector('header [data-control="back"]') as HTMLButtonElement).click();
    expect(h.log.unmounted).toBe(2);
    expect(h.shell.view()).toBe('home');
  });

  it('Author Mode has no door on the Hub', () => {
    const h = shellHarness();
    expect(h.root.textContent).not.toMatch(/Make your own lesson|Author Mode/);
  });

  it('destroy clears the page', () => {
    const h = shellHarness();
    h.shell.destroy();
    expect(h.root.childElementCount).toBe(0);
  });
});

describe('public API (skeleton/index.ts)', () => {
  it('exports the App-facing functions and readable constants', () => {
    for (const name of ['registerApp', 'parseManifest', 'diagnostic']) {
      expect(Object.keys(api), name).toContain(name);
    }
    for (const name of ['registerChecker', 'registerInterpreter', 'comparePose', 'compareSequence', 'createPlayer', 'DEFAULT_POSE_TOLERANCE', 'UNCERTAIN_MARGIN', 'RECORDING_FRAME_RATE_HZ', 'POSE_LEFT_SHOULDER']) {
      expect(Object.keys(api), name).not.toContain(name);
    }
  });

  it('exports no camera, MediaPipe, audio or socket access', () => {
    const names = Object.keys(api);
    for (const n of names) expect(n, n).not.toMatch(/camera|mediapipe|landmarker|audio|websocket|socket|stream|tracker|relay|getUserMedia/i);
  });

  it('registerApp stores the registration, registers its Interpreter, and rejects a duplicate id naming it', () => {
    const interpreter = holdInterpreter(100);
    api.registerApp('api-test-app', { interpreter });
    expect(getAppRegistration('api-test-app')?.interpreter).toBe(interpreter);
    expect(() => api.registerApp('api-test-app', {})).toThrow(/"api-test-app"/);
    expect(registerApp).toBe(api.registerApp);
  });
});

describe('home model: card fields (visual-design Req 12.5)', () => {
  it('passes the manifest icon and audience through, and defaults the icon and leaves the audience null', () => {
    const reg = registryOf(manifest('a', { order: 1, icon: 'hands', audience: 'For families' }), manifest('b', { order: 2 }));
    const model = buildHomeModel(reg);
    expect(model.apps.map((a) => [a.id, a.icon, a.audience])).toEqual([
      ['a', 'hands', 'For families'],
      ['b', 'spark', null],
    ]);
  });
});

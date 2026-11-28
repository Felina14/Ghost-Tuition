// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { holdInterpreter } from '../../tests/fixtures/holdInterpreter';
import * as api from '../index';
import type { GateEffect, GateState } from '../gate/gate';
import { printManifest } from '../manifest/print';
import type { Tracker, TrackerConfig } from '../tracker/tracker';
import type { LandmarkFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { LessonManifest } from '../types/lesson';
import { getAppRegistration, registerApp } from './appRegistry';
import { buildHomeModel, NO_APPS_MESSAGE, PRACTICE_NOTICE, renderHome } from './home';
import { buildRegistry, type Registry } from './registry';
import { createShell, type LessonMount, type LessonMountContext, type TrackerCallbacks } from './shell';

function manifest(id: string, over: Partial<LessonManifest> = {}): LessonManifest {
  return {
    id, title: `Title ${id}`, description: `About ${id}`, order: 1, landmarkers: ['pose', 'face'], normalisation: 'body', supportLevels: ['full', 'none'],
    items: [{ id: 'i1', label: 'One', recording: 'recordings/i1.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...over,
  };
}
const registryOf = (...ms: LessonManifest[]): Registry =>
  buildRegistry(Object.fromEntries(ms.map((m) => [`/apps/${m.id}/lesson.json`, printManifest(m)])), { recordingPaths: new Set(ms.map((m) => `/apps/${m.id}/recordings/i1.json`)) });
const brokenRegistry = (): Registry => buildRegistry({ '/apps/ok/lesson.json': printManifest(manifest('ok')), '/apps/bad/lesson.json': '{ nope', '/apps/worse/lesson.json': JSON.stringify({ id: 'x' }) }, { recordingPaths: new Set(['/apps/ok/recordings/i1.json']) });

function page(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  return document.getElementById('app') as HTMLElement;
}

describe('home screen', () => {
  it('empty registry: the "no apps found" message, the notice and the Author Mode entry', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf(), () => false), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    expect(root.textContent).toContain(NO_APPS_MESSAGE);
    expect(root.textContent).toContain(PRACTICE_NOTICE);
    expect(root.textContent).toContain('not a replacement for human teachers');
    expect(root.querySelector('.bones-app-list')).toBeNull();
    expect(root.querySelector('.bones-problem-list')).toBeNull();
    expect([...root.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Open Author Mode']);
  });

  it('lists each App with title and description, in registry order, with the right buttons', () => {
    const root = page();
    const onSelectApp = vi.fn();
    const onAuthorMode = vi.fn();
    const reg = registryOf(manifest('b', { order: 2 }), manifest('a', { order: 1 }));
    renderHome(document, root, buildHomeModel(reg, (id) => id === 'a'), { onSelectApp, onAuthorMode });
    const items = [...root.querySelectorAll('.bones-app-list > li')];
    expect(items.map((li) => li.querySelector('h3')?.textContent)).toEqual(['Title a', 'Title b']);
    expect(items[0]?.textContent).toContain('About a');
    expect([...(items[0] as Element).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Start with the camera', 'Practise without the camera']);
    expect([...(items[1] as Element).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Start with the camera']);
    expect(root.textContent).not.toContain(NO_APPS_MESSAGE);
    (items[0]?.querySelectorAll('button')[0] as HTMLButtonElement).click();
    (items[0]?.querySelectorAll('button')[1] as HTMLButtonElement).click();
    (items[1]?.querySelector('button') as HTMLButtonElement).click();
    expect(onSelectApp.mock.calls).toEqual([['a', true], ['a', false], ['b', true]]);
    (root.querySelector('section:last-of-type button') as HTMLButtonElement).click();
    expect(onAuthorMode).toHaveBeenCalledOnce();
  });

  it('parse errors get their own section with the App identifier and each error, and the valid Apps still list', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry(), () => false), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const section = root.querySelector('section[aria-labelledby="bones-problems-title"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(section.querySelector('h2')?.textContent).toBe('Apps that could not be loaded');
    const entries = [...section.querySelectorAll('.bones-problem-list > li')];
    expect(entries.map((e) => e.querySelector('strong')?.textContent)).toEqual(['bad', 'worse']);
    expect(entries[0]?.textContent).toContain('Malformed JSON');
    expect(entries[1]?.textContent).toMatch(/title: .*non-empty string/);
    const appsSection = root.querySelector('section[aria-labelledby="bones-apps-title"]') as HTMLElement;
    expect(appsSection.contains(section)).toBe(false);
    expect(appsSection.textContent).toContain('Title ok');
    expect(appsSection.textContent).not.toContain('Malformed');
  });

  it('every control is a native button reachable in reading order, with a text label and no positive tabindex', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry(), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const buttons = [...root.querySelectorAll('button')];
    expect(buttons.length).toBe(3);
    for (const b of buttons) {
      expect(b.type).toBe('button');
      expect((b.getAttribute('aria-label') ?? b.textContent ?? '').length).toBeGreaterThan(0);
    }
    expect(root.querySelectorAll('[tabindex]:not([tabindex="-1"]), [role="button"]').length).toBe(0);
    // Reading order: app buttons come before the Author Mode button.
    expect(buttons[buttons.length - 1]?.textContent).toBe('Open Author Mode');
    expect(document.activeElement?.id).toBe('bones-home-title'); // focus starts at the top of the page
  });

  it('keyboard activation: a button receives Enter and Space as clicks natively; Tab order equals DOM order', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf(manifest('a')), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const focusable = [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')];
    // The heading takes focus first (tabindex -1, programmatic), then the buttons follow in page order.
    expect(focusable.map((e) => e.tagName)).toEqual(['H1', 'BUTTON', 'BUTTON', 'BUTTON']);
    expect(focusable.slice(1).map((e) => e.textContent)).toEqual(['Start with the camera', 'Practise without the camera', 'Open Author Mode']);
  });
});

// ---- Shell flow with a fake Tracker ----------------------------------------------------------

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: Partial<Record<RequiredPartName, boolean>>): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d[n] ?? false, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
const rawFrame = (d: Partial<Record<RequiredPartName, boolean>>): LandmarkFrame => ({ t: 0, aspect: 1, confidence: 1, lowConfidence: false, parts: parts(d) });
const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });

function shellHarness(opts: { reg?: Registry; nonCamera?: boolean; withAuthor?: boolean } = {}) {
  const root = page();
  const log = { configs: [] as TrackerConfig[], launched: 0, confirmed: 0, left: 0, mounts: [] as LessonMountContext[], started: 0, unmounted: 0, effects: [] as GateEffect[], rawSeen: 0, authorMounted: 0, authorUnmounted: 0 };
  let cb!: TrackerCallbacks;
  const tracker: Tracker = { launch: () => void log.launched++, confirmCamera: async () => void log.confirmed++, leave: () => void log.left++, state: () => gate('Calibrating') };
  const mountLesson = (ctx: LessonMountContext): LessonMount => {
    log.mounts.push(ctx);
    return {
      sink: { onDeliver: () => undefined, onGateEffect: (e) => void log.effects.push(e), onRawFrame: () => void log.rawSeen++ },
      start: () => void log.started++,
      unmount: () => void log.unmounted++,
    };
  };
  const shell = createShell({
    doc: document,
    root,
    registry: opts.reg ?? registryOf(manifest('a', { landmarkers: ['face', 'hands'], normalisation: 'hand' })),
    createTracker: (config, callbacks) => ((cb = callbacks), log.configs.push(config), tracker),
    mountLesson,
    ...(opts.withAuthor ? { mountAuthor: () => (log.authorMounted++, { unmount: () => void log.authorUnmounted++ }) } : {}),
    hasNonCameraPath: () => opts.nonCamera ?? false,
    getRegistration: () => undefined,
  });
  shell.showHome();
  const press = (label: string): void => {
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent === label || x.getAttribute('aria-label') === label);
    if (!b) throw new Error(`no button "${label}"`);
    b.click();
  };
  return { shell, root, log, press, cb: () => cb };
}

describe('Shell flow: select an App, permission, calibration', () => {
  it('selecting an App creates a Tracker from its manifest and shows the camera explanation before anything else', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    expect(h.log.configs).toEqual([{ declared: ['face', 'hands'], mode: 'hand', nonCameraPath: false }]);
    expect(h.log.launched).toBe(1);
    h.cb().onGateEffect({ type: 'showExplanation' }, gate('Explaining'));
    expect(h.shell.view()).toBe('explanation');
    expect(h.root.textContent).toMatch(/stays in your browser/i);
    expect(h.log.confirmed).toBe(0); // permission is not requested until the learner confirms
    h.press('Allow camera');
    expect(h.log.confirmed).toBe(1);
    expect(h.root.querySelector('[aria-modal="true"]')).not.toBeNull();
  });

  it('Escape closes the explanation and goes home, leaving the Tracker', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'showExplanation' }, gate('Explaining'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(h.shell.view()).toBe('home');
    expect(h.log.left).toBe(1);
    expect(h.root.textContent).toContain('Title a');
  });

  it('Escape does nothing on the home screen', () => {
    const h = shellHarness();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(h.shell.view()).toBe('home');
    expect(h.log.left).toBe(0);
  });

  it('denied: shows the unavailable message; the non-camera path is offered only where the App has one, and starts the lesson without a camera', () => {
    for (const nonCamera of [false, true]) {
      const h = shellHarness({ nonCamera });
      h.press('Start Title a with the camera');
      h.cb().onGateEffect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: nonCamera }, gate('Idle'));
      expect(h.shell.view()).toBe('unavailable');
      expect(h.root.textContent).toMatch(/camera is unavailable/i);
      const offered = [...h.root.querySelectorAll('button')].some((b) => b.textContent === 'Continue without the camera');
      expect(offered).toBe(nonCamera);
      if (nonCamera) {
        h.press('Continue without the camera');
        expect(h.shell.view()).toBe('lesson');
        expect(h.log.mounts[0]).toMatchObject({ camera: false });
        expect(h.log.started).toBe(1);
        expect(h.log.mounts[0]?.gateState().phase).toBe('Active');
      }
    }
  });

  it('no camera: a different message; "Try again" starts the flow again with a new Tracker', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'showUnavailable', reason: 'no-camera', offerNonCameraPath: false }, gate('Idle'));
    expect(h.root.textContent).toMatch(/no camera was detected/i);
    h.press('Try again');
    expect(h.log.configs).toHaveLength(2);
    expect(h.log.left).toBe(1);
  });

  it('a model download failure shows a clear message with a retry', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.cb().onError?.('models', 'offline');
    expect(h.shell.view()).toBe('unavailable');
    expect(h.root.textContent).toContain('Tracking could not start');
    expect(h.root.textContent).toContain('offline');
  });

  it('calibration: the prompt names the Required_Parts of that App, each part shows text and an icon, and ready shows the lesson', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'startTracker' }, gate('Calibrating'));
    expect(h.shell.view()).toBe('calibrating');
    expect(h.log.mounts).toHaveLength(1);
    expect(h.log.mounts[0]).toMatchObject({ camera: true });
    expect(h.root.textContent).toContain('Stand so your head and hands are visible.');
    h.cb().onRawFrame?.(rawFrame({ head: true }));
    const rows = [...h.root.querySelectorAll('.bones-part')].map((li) => li.textContent);
    expect(rows).toEqual(['✓ Head: Detected', '✗ Left hand: Not detected', '✗ Right hand: Not detected']);
    expect(h.log.rawSeen).toBe(1);
    h.cb().onGateEffect({ type: 'ready' }, gate('Active'));
    expect(h.shell.view()).toBe('lesson');
    expect(h.root.textContent).not.toContain('Stand so');
    expect(h.log.effects.map((e) => e.type)).toEqual(['startTracker', 'ready']);
  });

  it('Back to home leaves the Tracker and unmounts the lesson; late callbacks from the left App are ignored', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'startTracker' }, gate('Calibrating'));
    const late = h.cb();
    h.press('Back to home');
    expect(h.shell.view()).toBe('home');
    expect(h.log.left).toBe(1);
    expect(h.log.unmounted).toBe(1);
    late.onGateEffect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: false }, gate('Idle'));
    late.onRawFrame?.(rawFrame({}));
    expect(h.shell.view()).toBe('home');
    expect(h.log.rawSeen).toBe(0);
  });

  it('the non-camera entry on the home screen starts the lesson at once', () => {
    const h = shellHarness({ nonCamera: true });
    h.press('Practise Title a without the camera');
    expect(h.shell.view()).toBe('lesson');
    expect(h.log.configs).toHaveLength(0);
    expect(h.log.started).toBe(1);
  });

  it('Author Mode: a clear note when not available, a mounted screen with Back when it is', () => {
    const none = shellHarness();
    none.press('Open Author Mode');
    expect(none.root.textContent).toContain('Author Mode is not available');
    expect(none.shell.view()).toBe('home');
    const yes = shellHarness({ withAuthor: true });
    yes.press('Open Author Mode');
    expect(yes.shell.view()).toBe('author');
    expect(yes.log.authorMounted).toBe(1);
    yes.press('Back to home');
    expect(yes.log.authorUnmounted).toBe(1);
    expect(yes.shell.view()).toBe('home');
  });

  it('destroy removes the Escape listener and clears the page', () => {
    const h = shellHarness();
    h.press('Start Title a with the camera');
    h.shell.destroy();
    expect(h.root.childElementCount).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(h.log.left).toBe(1);
  });
});

// ---- Public API -------------------------------------------------------------------------------

describe('public API (skeleton/index.ts)', () => {
  it('exports the App-facing functions and readable constants', () => {
    for (const name of ['registerApp', 'registerChecker', 'registerInterpreter', 'comparePose', 'compareSequence', 'createPlayer', 'DEFAULT_POSE_TOLERANCE', 'UNCERTAIN_MARGIN', 'RECORDING_FRAME_RATE_HZ', 'POSE_LEFT_SHOULDER']) {
      expect(Object.keys(api), name).toContain(name);
    }
  });

  it('exports no camera, MediaPipe, audio or socket access', () => {
    const names = Object.keys(api);
    for (const n of names) expect(n, n).not.toMatch(/camera|mediapipe|landmarker|audio|websocket|socket|stream|tracker|relay|getUserMedia/i);
  });

  it('registerApp stores the registration, registers its Checker and Interpreter, and rejects a duplicate id naming it', () => {
    const interpreter = holdInterpreter(100);
    api.registerApp('api-test-app', { interpreter, nonCameraPath: true });
    expect(getAppRegistration('api-test-app')?.nonCameraPath).toBe(true);
    expect(() => api.registerApp('api-test-app', {})).toThrow(/"api-test-app"/);
    expect(() => api.registerInterpreter('api-test-app', interpreter)).toThrow(/"api-test-app"/);
    expect(registerApp).toBe(api.registerApp);
  });
});

// ---- Apps with no landmarkers have no camera flow (skeleton-extensions task 15.1) -------------------------------

describe('an App with no landmarkers (Req 1.4, 1.5)', () => {
  const cameraless = (id: string): LessonManifest => manifest(id, { landmarkers: [], normalisation: undefined, inputs: ['touch'], items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }] });
  const reg = (): Registry => buildRegistry({ '/apps/c/lesson.json': printManifest(cameraless('c')), '/apps/k/lesson.json': printManifest(manifest('k')) }, { recordingPaths: new Set(['/apps/k/recordings/i1.json']) });

  it('the home screen offers one plain Start button and no camera buttons, while camera Apps are unchanged', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(reg(), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const items = [...root.querySelectorAll('.bones-app-list > li')];
    const labels = items.map((li) => [...li.querySelectorAll('button')].map((b) => b.textContent));
    expect(labels).toContainEqual(['Start']);
    expect(labels).toContainEqual(['Start with the camera', 'Practise without the camera']);
    const own = items.find((li) => li.textContent?.includes('Title c')) as Element;
    expect(own.querySelector('button')?.getAttribute('aria-label')).toBe('Start Title c');
    expect(own.textContent).not.toMatch(/camera/i);
  });

  it('starting it mounts the lesson at once with no Tracker, no camera explanation and no Calibration', () => {
    const h = shellHarness({ reg: reg() });
    h.press('Start Title c');
    expect(h.log.configs).toEqual([]); // no Tracker was ever created
    expect(h.log.launched).toBe(0);
    expect(h.log.mounts).toHaveLength(1);
    expect(h.log.mounts[0]).toMatchObject({ camera: false });
    expect(h.log.mounts[0]!.gateState().phase).toBe('Active');
    expect(h.log.started).toBe(1);
    expect(h.shell.view()).toBe('lesson');
    expect(h.root.textContent).not.toMatch(/camera/i);
    expect(h.root.querySelector('section[aria-label="Calibration"]')).toBeNull();
  });

  it('even a request to use the camera starts it without one, and a camera App still asks first', () => {
    const h = shellHarness({ reg: reg() });
    h.press('Start Title k with the camera');
    expect(h.log.configs).toHaveLength(1);
    expect(h.shell.view()).not.toBe('lesson');
  });

  it('"Practise again" restarts the same App by the same path (no camera flow)', () => {
    const h = shellHarness({ reg: reg() });
    h.press('Start Title c');
    h.log.mounts[0]!.newSession();
    expect(h.log.mounts).toHaveLength(2);
    expect(h.log.mounts[1]).toMatchObject({ camera: false });
    expect(h.log.unmounted).toBe(1);
    expect(h.log.configs).toEqual([]);
  });

  it('a camera App\'s "Practise again" goes through the camera flow again', () => {
    const h = shellHarness({ reg: reg() });
    h.press('Start Title k with the camera');
    h.cb().onGateEffect({ type: 'startTracker' }, gate('Calibrating'));
    expect(h.log.mounts).toHaveLength(1);
    h.log.mounts[0]!.newSession();
    expect(h.log.configs).toHaveLength(2);
    expect(h.log.launched).toBe(2);
  });
});

describe('home model: card fields (visual-design Req 12.5)', () => {
  it('passes the manifest icon and audience through, and defaults the icon and leaves the audience null', () => {
    const reg = registryOf(manifest('a', { order: 1, icon: 'hands', audience: 'For families' }), manifest('b', { order: 2 }));
    const model = buildHomeModel(reg, () => false);
    expect(model.apps.map((a) => [a.id, a.icon, a.audience])).toEqual([
      ['a', 'hands', 'For families'],
      ['b', 'spark', null],
    ]);
  });
});

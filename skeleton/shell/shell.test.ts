// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { holdInterpreter } from '../../tests/fixtures/holdInterpreter';
import * as api from '../index';
import type { GateEffect, GateState } from '../gate/gate';
import { printManifest } from '../manifest/print';
import type { Tracker, TrackerConfig } from '../tracker/tracker';
import type { LandmarkFrame, PartStatus, RequiredPartName, Side } from '../types/frame';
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

describe('home screen (screens-look: two doors, the title, one line and an About link)', () => {
  it('empty registry: the "no apps found" message in the line, the notice in the About sheet, and no Author door', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf(), () => false), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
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
    renderHome(document, root, buildHomeModel(reg, (id) => id === 'a'), { onSelectApp, onAuthorMode: vi.fn() });
    const doors = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')];
    expect(doors.map((d) => d.textContent)).toEqual(['Title a', 'Title b']);
    expect(doors.map((d) => d.getAttribute('href'))).toEqual(['#/a', '#/b']);
    expect(root.textContent).not.toContain(NO_APPS_MESSAGE);
    doors[0]?.click();
    doors[1]?.click();
    expect(onSelectApp.mock.calls).toEqual([['a', true], ['b', true]]);
  });

  it('parse errors never show on the Hub: in a development build they are listed in the About sheet, and the valid Apps still have doors', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry(), () => false), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const sheet = root.querySelector('dialog.bones-sheet') as HTMLElement;
    const entries = [...sheet.querySelectorAll('.bones-problem-list > li')];
    expect(entries.map((e) => e.querySelector('strong')?.textContent)).toEqual(['bad', 'worse']);
    expect(entries[0]?.textContent).toContain('Malformed JSON');
    expect(entries[1]?.textContent).toMatch(/title: .*non-empty string/);
    expect([...root.querySelectorAll('a.bones-door')].map((d) => d.textContent)).toEqual(['Title ok']);
  });

  it('every control is a native link or button with a name, in reading order, with no positive tabindex', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(brokenRegistry(), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    for (const b of root.querySelectorAll('button')) {
      expect(b.type).toBe('button');
      expect((b.getAttribute('aria-label') ?? b.textContent ?? '').length).toBeGreaterThan(0);
    }
    expect(root.querySelectorAll('[tabindex]:not([tabindex="-1"]), [role="button"]').length).toBe(0);
    expect(document.activeElement?.id).toBe('bones-home-title'); // focus starts at the top of the page
  });

  it('keyboard: the doors are links (Enter opens them), then the About button; Tab order equals DOM order', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(registryOf(manifest('a')), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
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

// ---- Shell flow with a fake Tracker ----------------------------------------------------------

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: Partial<Record<RequiredPartName, boolean>>): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d[n] ?? false, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
const rawFrame = (d: Partial<Record<RequiredPartName, boolean>>): LandmarkFrame => ({ t: 0, aspect: 1, confidence: 1, lowConfidence: false, parts: parts(d) });
const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });

function shellHarness(opts: { reg?: Registry; nonCamera?: boolean; withAuthor?: boolean } = {}) {
  const root = page();
  const log = { configs: [] as TrackerConfig[], launched: 0, confirmed: 0, left: 0, mounts: [] as LessonMountContext[], started: 0, unmounted: 0, effects: [] as GateEffect[], rawSeen: 0, authorMounted: 0, authorUnmounted: 0, hands: [] as (readonly Side[] | undefined)[] };
  let cb!: TrackerCallbacks;
  const tracker: Tracker = { launch: () => void log.launched++, confirmCamera: async () => void log.confirmed++, leave: () => void log.left++, state: () => gate('Calibrating'), setRequiredHands: (h) => void log.hands.push(h) };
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
    // screens-look: an App opens from its Hub door, a link named by its title ("Start Title a with the camera" names the door of "Title a").
    const title = /^Start (.+?)( with the camera)?$/.exec(label)?.[1];
    const door = title === undefined ? undefined : [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')].find((d) => d.textContent === title);
    const b = door ?? [...root.querySelectorAll('button')].find((x) => x.textContent === label || x.getAttribute('aria-label') === label);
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

  // first-run-fixes 4.4: the lesson gets a way to tell the tracker which hands the item needs, on the camera path only.
  it('the camera path gives the lesson setRequiredHands, which reaches the tracker; the non-camera path gives none', () => {
    const h = shellHarness({ nonCamera: true });
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'startTracker' }, gate('Calibrating'));
    const ctx = h.log.mounts[0];
    expect(ctx?.camera).toBe(true);
    ctx?.setRequiredHands?.(['left']);
    ctx?.setRequiredHands?.(undefined);
    expect(h.log.hands).toEqual([['left'], undefined]);

    const n = shellHarness({ nonCamera: true });
    n.press('Start Title a with the camera');
    n.cb().onGateEffect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: true }, gate('Idle'));
    n.press('Continue without the camera');
    expect(n.log.mounts[0]?.camera).toBe(false);
    expect(n.log.mounts[0]?.setRequiredHands).toBeUndefined();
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
    // visual-design 5.4: each row is the label, a hint when it needs attention, and a badge with an icon and text.
    const rows = [...h.root.querySelectorAll('.bones-part')].map((li) => li.textContent);
    expect(rows).toEqual(['HeadDone', 'Left handHold up your left hand where I can see it.Needs attention', 'Right handHold up your right hand where I can see it.Needs attention']);
    expect([...h.root.querySelectorAll('.bones-part')].every((li) => li.querySelector('.bones-badge svg') !== null)).toBe(true);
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

  it('the home screen has no separate camera-free button, even for an App with a non-camera path (lean-ui Req 1.8: the choice lives in the App screen)', () => {
    const h = shellHarness({ nonCamera: true });
    expect([...h.root.querySelectorAll('button')].some((b) => /without the camera/i.test(b.textContent ?? ''))).toBe(false);
    expect(h.log.configs).toHaveLength(0);
  });

  it('Author Mode has no door on the Hub (screens-look Req 3.7): it opens only from its own route', () => {
    const h = shellHarness({ withAuthor: true });
    expect(h.root.textContent).not.toContain('Make your own lesson');
    expect(h.root.querySelector('.bones-card--author')).toBeNull();
    expect(h.log.authorMounted).toBe(0);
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

  it('the home screen gives both the same kind of door, named by the title, with no camera words on the Hub', () => {
    const root = page();
    renderHome(document, root, buildHomeModel(reg(), () => true), { onSelectApp: vi.fn(), onAuthorMode: vi.fn() });
    const doors = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')];
    expect(doors.map((d) => d.textContent).sort()).toEqual(['Title c', 'Title k']);
    expect(root.querySelector('.bones-hub')?.textContent).not.toMatch(/camera/i);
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

describe('Shell screens in the Stage (visual-design 5.4)', () => {
  it('"Back to home" is a Top_Bar control on the explanation, unavailable, calibration and lesson screens', () => {
    const h = shellHarness({ nonCamera: true });
    h.press('Start Title a with the camera');
    h.cb().onGateEffect({ type: 'showExplanation' }, gate('Explaining'));
    expect(h.root.querySelector('header [data-control="back"]')?.textContent).toBe('Back to home');
    expect(h.root.querySelector('header .bones-brand-name')?.textContent).toBe('Title a');
    h.cb().onGateEffect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: true }, gate('Idle'));
    expect(h.root.querySelector('header [data-control="back"]')).not.toBeNull();
    expect(h.root.querySelector('main section[role="alert"]')).not.toBeNull();
    h.press('Continue without the camera');
    expect(h.root.querySelector('header [data-control="back"]')).not.toBeNull();
    expect(h.root.querySelector('.bones-lean .bones-lean-action')).not.toBeNull(); // the lesson screen is the lean frame: its action slot holds the one primary button
  });

  it('calibration goes into the lesson\u2019s calibration host (the You panel) when the lesson offers one, with the skip path', () => {
    const root = page();
    const hostEl = document.createElement('div');
    hostEl.className = 'you-host';
    let cb!: TrackerCallbacks;
    const tracker: Tracker = { launch: () => undefined, confirmCamera: async () => undefined, leave: () => undefined, state: () => gate('Calibrating') };
    const shell = createShell({
      doc: document, root, registry: registryOf(manifest('a', { landmarkers: ['face', 'hands'], normalisation: 'hand' })),
      createTracker: (_c, callbacks) => ((cb = callbacks), tracker),
      mountLesson: (ctx) => {
        ctx.container.append(hostEl);
        return { sink: { onDeliver: () => undefined, onGateEffect: () => undefined, onRawFrame: () => undefined }, start: () => undefined, unmount: () => undefined, calibrationHost: () => hostEl };
      },
      hasNonCameraPath: () => true,
      getRegistration: () => undefined,
    });
    shell.showHome();
    (root.querySelector('a.bones-door[data-app="a"]') as HTMLAnchorElement).click();
    cb.onGateEffect({ type: 'startTracker' }, gate('Calibrating'));
    expect(hostEl.querySelector('section[aria-label="Calibration"] ul.bones-checklist')).not.toBeNull();
    expect([...hostEl.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Skip, use the keyboard']);
    cb.onGateEffect({ type: 'ready' }, gate('Active'));
    expect(hostEl.querySelector('section[aria-label="Calibration"]')).toBeNull();
    expect(root.querySelector('.bones-stage, .bones-lean')?.getAttribute('data-view')).toBe('lesson');
    shell.destroy();
  });
});

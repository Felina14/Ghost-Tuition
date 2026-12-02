// @vitest-environment jsdom
// lean-ui task 8 (P10): the App screens are the lean frame. The real shell, the real lesson screen and the real registered Phantom Abacus and Photo Run Apps run
// here; only the camera device, the landmark models and the clock are fake. It lives in the host `tests/` folder because it mounts the real Apps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import '../apps/run/index';
import { createMotionStore } from '../skeleton/ambient/motion';
import type { GateState } from '../skeleton/gate/gate';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell, type LessonMount, type LessonMountContext, type Shell, type ShellHost } from '../skeleton/shell/shell';
import type { Tracker } from '../skeleton/tracker/tracker';
import type { LessonManifest } from '../skeleton/types/lesson';
import { primaryButtons } from '../skeleton/ui/components/button';
import { tabbables } from './fixtures/accessibleName';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function fakeWin(): Window & typeof globalThis {
  return { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, innerWidth: 1280, innerHeight: 720, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined } as unknown as Window & typeof globalThis;
}

/** What a person can operate on the screen, and that is on the screen: not hidden, and not in a hidden subtree. */
function visibleControls(root: ParentNode): HTMLElement[] {
  // A closed dialog (the info sheet) is not on the screen either.
  return [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, [role="switch"]')].filter((e) => e.closest('[hidden]') === null && e.closest('dialog:not([open])') === null);
}

/** The controls that may be outside the tray: the top bar, the tray toggle itself, the one primary action, the air switch, the ask control (in Bones' column, Req 3.12) and whatever an App draws in its own work area. */
function outsideTheTray(root: HTMLElement): HTMLElement[] {
  // screens-look: the small replay button on the bubble is allowed beside the bubble too.
  return visibleControls(root).filter((e) => e.closest('.bones-tray') === null && e.closest('.bones-lean-bar, .bones-lean-tools, .bones-lean-action, .bones-air-switch, .bones-free, .bones-work-view, .bones-replay') === null && !e.classList.contains('bones-replay'));
}

// ---- The real shell on a fake window with history ---------------------------------------------------------------------------------

function fakeHost(initial: string): ShellHost {
  let hash = initial;
  const ls = new Set<() => void>();
  return {
    location: {
      get hash(): string {
        return hash;
      },
      set hash(v: string) {
        if (v === hash) return;
        hash = v;
        [...ls].forEach((l) => l());
      },
    },
    addEventListener: (_t, l) => void ls.add(l),
    removeEventListener: (_t, l) => void ls.delete(l),
  };
}

function page(initial: string) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const host = fakeHost(initial);
  const log = { trackers: 0, launched: 0, confirmed: 0 };
  const tracker: Tracker = { launch: () => void log.launched++, confirmCamera: async () => void log.confirmed++, leave: () => undefined, state: () => ({ ...ACTIVE, phase: 'Calibrating' }) };
  const motion = createMotionStore({ reduced: false });
  const frames = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined };
  const shell: Shell = createShell({
    doc: document,
    root,
    registry: discoverRegistry(),
    host,
    motion,
    frames,
    createTracker: () => (log.trackers++, tracker),
    mountLesson: createLessonMount({ win: fakeWin(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null }),
  });
  return { root, host, log, shell };
}

describe('every App route is one lean screen (P10)', () => {
  it('#/abacus: one .bones-lean, exactly one primary button, and every other control in the tray', () => {
    const { root, shell } = page('#/abacus');
    expect(root.querySelectorAll('.bones-lean')).toHaveLength(1);
    expect(root.querySelectorAll('.bones-stage')).toHaveLength(0);
    const primary = primaryButtons(root).filter((b) => b.closest('[hidden]') === null);
    expect(primary).toHaveLength(1);
    expect(root.querySelector('.bones-lean-action')?.contains(primary[0] as Node)).toBe(true);
    expect(outsideTheTray(root).map((e) => e.outerHTML.slice(0, 160))).toEqual([]);
    shell.destroy();
  });

  // Photo Run sets minimalChrome (photo-run-polish Req 13): the generic bottom action (Start over) is not shown, because the game's own work area
  // holds the step's one primary action (the picture choice, then Play). Every other generic control is still in the tray.
  it('#/run: one .bones-lean, no generic primary button shown (minimalChrome), and every other control in the tray', () => {
    const { root, shell } = page('#/run');
    expect(root.querySelectorAll('.bones-lean')).toHaveLength(1);
    expect(root.querySelectorAll('.bones-stage')).toHaveLength(0);
    expect(primaryButtons(root).filter((b) => b.closest('[hidden]') === null)).toHaveLength(0);
    expect(root.querySelector('.bones-work-view')).not.toBeNull();
    expect(outsideTheTray(root).map((e) => e.outerHTML.slice(0, 160))).toEqual([]);
    shell.destroy();
  });

  it('the page has the top bar controls, the Motion control and the ghosts behind the screen', () => {
    const { root, shell } = page('#/abacus');
    const bar = root.querySelector('.bones-lean-bar') as HTMLElement;
    // The Phantom Abacus board is a Look bar screen (screens-look Req 2.2): four icons on the right; Voice, Pause and Motion are rows in the tray.
    expect([...bar.querySelectorAll('button')].map((b) => b.dataset['control'])).toEqual(['sound', 'captions', 'info', 'back']);
    const tray = root.querySelector('.bones-tray') as HTMLElement;
    for (const id of ['voice', 'pause', 'motion']) expect(tray.querySelector(`[data-tool="${id}"] button`), id).not.toBeNull();
    expect(root.querySelector('.bones-ambient')).not.toBeNull();
    // The ghosts are painted behind the screen: their layer comes first in the page.
    expect(root.firstElementChild?.classList.contains('bones-ambient')).toBe(true);
    expect(root.querySelector('.bones-ambient')?.getAttribute('aria-hidden')).toBe('true');
    shell.destroy();
  });

  it('with the air switch off there is no camera element and no camera is started; turning it on puts the picture in the corner window', () => {
    const { root, log, shell } = page('#/abacus');
    const camera = root.querySelector('.bones-lean-camera') as HTMLElement;
    expect(camera.hidden).toBe(true);
    expect(camera.children).toHaveLength(0);
    expect(root.querySelector('video')).toBeNull();
    expect(log.trackers).toBe(0);
    const sw = root.querySelector('[role="switch"]') as HTMLButtonElement;
    expect(sw.getAttribute('aria-checked')).toBe('false');
    sw.click();
    expect(log.trackers).toBe(1); // the learner's yes starts the camera path, and nothing else does
    expect(camera.hidden).toBe(false);
    expect(camera.querySelector('video.bones-preview')).not.toBeNull();
    expect(camera.querySelector('canvas.bones-learner-canvas')).not.toBeNull();
    expect(root.querySelector('.bones-lean-work video')).toBeNull();
    // The corner window has its place and size from the pure layout (screens-look `lookLayout`), not from the page.
    expect(camera.style.width).toMatch(/^\d+px$/);
    expect(camera.style.height).toMatch(/^\d+px$/);
    sw.click();
    expect(camera.hidden).toBe(true);
    expect(root.querySelector('video')).toBeNull();
    shell.destroy();
  });

  it('the tools toggle is last in tab order before the camera slot, and the work comes before the primary action', () => {
    const { root, shell } = page('#/abacus');
    const order = tabbables(root.querySelector('.bones-lean') as HTMLElement);
    const lean = root.querySelector('.bones-lean') as HTMLElement;
    const slot = (sel: string): HTMLElement => lean.querySelector(sel) as HTMLElement;
    const idx = (sel: string): number => [...lean.children].indexOf(slot(sel));
    expect(idx('.bones-lean-work')).toBeLessThan(idx('.bones-lean-action'));
    expect(idx('.bones-lean-action')).toBeLessThan(idx('.bones-lean-tools'));
    expect(idx('.bones-lean-tools')).toBeLessThan(idx('.bones-lean-camera'));
    const toggle = slot('.bones-tray-toggle');
    expect(order.indexOf(toggle)).toBeGreaterThan(order.indexOf(slot('.bones-primary-action')));
    // The Look bar screen puts the Tools button last in the bottom row, after Check and the ask pill (screens-look Req 2.11, 2.12).
    expect(slot('.bones-lean-action').lastElementChild).toBe(toggle);
    // Nothing on the screen that can be tabbed to follows it: only the tray itself, the status side (empty at rest), the closed info sheet and the recap panel.
    const after = order
      .slice(order.indexOf(toggle) + 1)
      .filter((e) => slot('.bones-lean-tools').contains(e) === false && e.closest('.bones-lesson') === null && e.closest('dialog:not([open])') === null && e.closest('[hidden]') === null);
    expect(after).toEqual([]);
    shell.destroy();
  });

  it('opening the tray shows the tools without moving the work', () => {
    const { root, shell } = page('#/abacus');
    const work = root.querySelector('.bones-lean-work') as HTMLElement;
    // Its place and size (opening the tray stops a demonstration that is playing, which redraws the board, but the work never moves).
    const before = work.getAttribute('style');
    const toggle = root.querySelector('.bones-tray-toggle') as HTMLButtonElement;
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('.bones-tray')?.hasAttribute('hidden')).toBe(false);
    expect(work.getAttribute('style')).toBe(before);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    shell.destroy();
  });
});

// ---- Controls follow the declared inputs (finding 1) ------------------------------------------------------------------------------

describe('only the controls an App\'s declared inputs need, and only in the tray (P10, Req 3.11, 9.8)', () => {
  const NAMES = {
    pen: /pen (up|down)/i,
    done: /^done$/i,
    clear: /^clear$/i,
    typed: /type your answer/i,
    submit: /^submit$/i,
    talk: /say your answer|hold to talk|talk/i,
  };
  const textOf = (e: HTMLElement): string => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();

  function mountSample(inputs: LessonManifest['inputs'] | undefined) {
    document.body.innerHTML = '';
    const container = document.createElement('div');
    document.body.append(container);
    const manifest: LessonManifest = {
      id: 'sample', title: 'Sample', description: 'd', order: 1, landmarkers: inputs?.includes('air') ? ['hands'] : [], supportLevels: ['full'], ...(inputs ? { inputs } : {}),
      ...(inputs?.includes('voice') ? { speechLanguages: ['en-US'] } : {}),
      items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L', items: ['i1'] }],
    } as LessonManifest;
    const ctx = { app: { id: 'sample', title: 'Sample', description: 'd', manifest, path: '/apps/sample/lesson.json' }, registration: undefined, camera: false, container, gateState: () => ACTIVE, newSession: () => undefined } as LessonMountContext;
    const mounted: LessonMount = createLessonMount({ win: fakeWin(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
    mounted.start();
    const all = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('button, input, select, textarea, [role="switch"]')];
    const inTray = (re: RegExp): HTMLElement[] => all().filter((e) => e.closest('.bones-tray') !== null && re.test(textOf(e)));
    const outside = (re: RegExp): HTMLElement[] => visibleControls(container).filter((e) => e.closest('.bones-tray') === null && re.test(textOf(e)));
    return { container, mounted, all, inTray, outside };
  }

  it('Phantom Abacus: no pen, Done, typed-answer, Submit, language or hold-to-talk control outside the tray, and the ones it uses are in it', () => {
    const { root, shell } = page('#/abacus');
    const outside = visibleControls(root).filter((e) => e.closest('.bones-tray') === null);
    for (const [name, re] of Object.entries(NAMES)) expect(outside.filter((e) => re.test(textOf(e))).map((e) => `${name}: ${e.outerHTML.slice(0, 70)}`), name).toEqual([]);
    expect(outside.filter((e) => e.tagName === 'SELECT' || e.tagName === 'INPUT').filter((e) => e.closest('.bones-free') === null)).toEqual([]);
    const tray = root.querySelector('.bones-tray') as HTMLElement;
    // The abacus declares touch, air and voice, so the controls for those are there, in the tray.
    expect([...tray.querySelectorAll('button')].some((b) => NAMES.pen.test(textOf(b)))).toBe(true);
    // No Done on the Look bar board: Check ends the attempt (screens-look Req 2.17).
    expect([...root.querySelectorAll<HTMLElement>('.bones-lean button')].some((b) => NAMES.done.test(textOf(b)))).toBe(false);
    expect(tray.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect(tray.querySelector('[aria-label="Say your answer"], select')).not.toBeNull();
    shell.destroy();
  });

  it('Photo Run: none of those controls anywhere, in or out of the tray', () => {
    const { root, shell } = page('#/run');
    for (const e of [...root.querySelectorAll<HTMLElement>('.bones-lean button, .bones-lean input, .bones-lean select')]) {
      for (const [name, re] of Object.entries(NAMES)) if (name !== 'clear') expect(re.test(textOf(e)), `${name}: ${textOf(e)}`).toBe(false);
    }
    expect(root.querySelector('form[aria-label="Type your answer"]')).toBeNull(); // an App that draws its own work area has no typed answer
    shell.destroy();
  });

  it('an App that declares no input shows none of them at all', () => {
    const t = mountSample(undefined);
    for (const re of Object.values(NAMES)) expect(t.all().filter((e) => re.test(textOf(e))).map((e) => e.outerHTML.slice(0, 60))).toEqual([]);
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).toBeNull();
    t.mounted.unmount();
  });

  it('air: the pen, Done and the typed answer are in the tray and the P key works with the tray closed; no microphone', () => {
    const t = mountSample(['air']);
    expect(t.inTray(NAMES.pen)).toHaveLength(1);
    expect(t.inTray(NAMES.done)).toHaveLength(1);
    expect(t.inTray(NAMES.typed).length + t.container.querySelectorAll('.bones-tray form[aria-label="Type your answer"]').length).toBeGreaterThan(0);
    expect(t.outside(NAMES.pen)).toEqual([]);
    expect(t.outside(NAMES.done)).toEqual([]);
    expect(t.container.querySelector('.bones-tray')?.hasAttribute('hidden')).toBe(true); // closed
    const pen = t.inTray(NAMES.pen)[0] as HTMLElement;
    expect(pen.getAttribute('aria-pressed')).toBe('false');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    expect(pen.getAttribute('aria-pressed')).toBe('true'); // the shortcut reached the pen with the tray closed
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'p', bubbles: true }));
    expect(pen.getAttribute('aria-pressed')).toBe('false');
    expect(t.container.querySelector('[aria-label="Say your answer"]')).toBeNull();
    t.mounted.unmount();
  });

  it('touch: the writing controls and the typed answer are in the tray; no pen and no microphone', () => {
    const t = mountSample(['touch']);
    expect(t.inTray(NAMES.done)).toHaveLength(1);
    expect(t.outside(NAMES.done)).toEqual([]);
    expect(t.container.querySelector('.bones-tray form[aria-label="Type your answer"]')).not.toBeNull();
    expect(t.all().filter((e) => NAMES.pen.test(textOf(e)))).toEqual([]);
    expect(t.container.querySelector('[aria-label="Say your answer"]')).toBeNull();
    t.mounted.unmount();
  });

  it('voice: the microphone with its language and the typed answer are in the tray; no pen and no writing controls', () => {
    const t = mountSample(['voice']);
    const tray = t.container.querySelector('.bones-tray') as HTMLElement;
    expect(tray.querySelector('select, [aria-label="Say your answer"]')).not.toBeNull();
    expect(tray.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect(t.all().filter((e) => NAMES.pen.test(textOf(e)) || NAMES.done.test(textOf(e)))).toEqual([]);
    expect(visibleControls(t.container).filter((e) => e.closest('.bones-tray') === null && (e.tagName === 'SELECT' || e.tagName === 'INPUT'))).toEqual([]);
    t.mounted.unmount();
  });
});

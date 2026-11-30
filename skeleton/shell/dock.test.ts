// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// camera-mirror-fix, task 1.6 (bug 5): the tracking banner, the manual pause card and the wrong-rod message are drawn over the work area (the video and the
// board). Were expected failures until tasks 5.1 to 5.3 and are normal tests since: they moved into a dock below the work area (`.bones-status-dock`, after `.bones-you-stack`).
// Fixture manifests with made-up ids; no App, camera, microphone or network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const HINT = 'Move your hand over the Ones column.';
const items: Item[] = [{ id: 'i0', label: 'cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } }];
const manifest = (): LessonManifest => ({ id: 'app', title: 'Sample', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0'] }] });
// A mistake whose body part is not a drawable part of the skeleton (a rod or column), as the abacus's wrong-rod event is.
const rodChecker: Checker<never, 'transcript'> = {
  check: (): CheckResult => ({ status: 'mistake', mistake: { code: 'wrong-rod', bodyPart: 'rod', expected: 'ones', actual: 'tens', hint: HINT } }),
};

let mounts: LessonMount[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function mount(gate: () => GateState) {
  const win = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, AudioContext: class { close = async () => undefined; }, crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() }, navigator: {}, matchMedia: undefined } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  const m = manifest();
  const registration = { transcriptChecker: { checker: rodChecker as never, targetFor: (i: Item) => i.target } } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` }, registration, camera: false, container, gateState: gate, newSession: () => undefined };
  const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
  mounts.push(mounted);
  mounted.start();
  return { mounted, container, q: <T extends Element>(sel: string): T => container.querySelector(sel) as T };
}

describe('camera-mirror-fix: status messages sit below the work area', () => {
  // repro of (fixed by task 5.1) camera-mirror-fix 1.12 (P-M12): the tracking-loss banner used to be a child of the video box.
  it('the tracking-loss banner is in the dock, after the video box, not inside it', () => {
    let gate = ACTIVE;
    const t = mount(() => gate);
    gate = PAUSED;
    t.mounted.sink.onGateEffect({ type: 'pause' }, PAUSED);
    const banner = t.q<HTMLElement>('.bones-pause-banner');
    expect(banner.closest('.bones-you-stack')).toBeNull();
    const dock = banner.closest('.bones-status-dock');
    expect(dock).not.toBeNull();
    expect(t.q<HTMLElement>('.bones-you-stack').compareDocumentPosition(dock as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // repro of (fixed by task 5.3) camera-mirror-fix 1.12 (P-M12): the manual pause card used to be a stage dialog.
  it('the manual pause card is in the dock, not a dialog over the stage', () => {
    const t = mount(() => ACTIVE);
    (t.container.querySelector('header [data-control="pause"]') as HTMLButtonElement).click();
    const card = t.q<HTMLElement>('.bones-overlay');
    expect(card.hidden).toBe(false);
    expect(card.closest('.bones-status-dock')).not.toBeNull();
  });

  // repro of (fixed by task 5.2) camera-mirror-fix 1.11 (P-M12, P-M13): a wrong-rod message had no card of its own below the work area.
  it('a mistake that names no body part of the skeleton shows its hint in a status card in the dock', () => {
    const t = mount(() => ACTIVE);
    const input = t.q<HTMLInputElement>('form[aria-label="Type your answer"] input');
    input.value = 'x';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    const card = t.q<HTMLElement>('.bones-status-dock .bones-status-card');
    expect(card).not.toBeNull();
    expect(card.getAttribute('role')).toBe('status');
    expect(card.textContent).toContain(HINT);
    expect(card.closest('.bones-you-stack')).toBeNull();
  });
});

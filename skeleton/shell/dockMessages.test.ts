// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAUSE_BANNER_MAX_HEIGHT_RATIO, STATUS_CARD_MAX_HEIGHT_RATIO } from '../constants';
import type { GateState } from '../gate/gate';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { dockPriority, type DockMessage } from '../ui/components/dock';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// camera-mirror-fix, task 5 (P-M12, P-M13, dockPriority): the status dock below the work area. Fixture manifests with made-up ids; no camera, microphone or network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const HINT = 'Move your hand over the Ones column, on your right.';
const items: Item[] = [{ id: 'i0', label: 'cat', pass: { consecutiveCorrect: 5 }, target: { expected: 'cat' } }];
const manifest = (): LessonManifest => ({ id: 'app', title: 'Sample', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0'] }] });
// 'cat' is right; 'rod' is a mistake with no body part; 'hand' is a mistake that names a part of the skeleton.
const checker: Checker<never, 'transcript'> = {
  check: (input): CheckResult =>
    input.text === 'cat'
      ? { status: 'correct' }
      : input.text === 'hand'
        ? { status: 'mistake', mistake: { code: 'wrong-finger', bodyPart: 'right hand', expected: 'index', actual: 'thumb', hint: 'Use your index finger.' } }
        : { status: 'mistake', mistake: { code: 'wrong-rod', bodyPart: 'rods', expected: 'ones', actual: 'tens', hint: HINT } },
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
  const registration = { transcriptChecker: { checker: checker as never, targetFor: (i: Item) => i.target } } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` }, registration, camera: false, container, gateState: gate, newSession: () => undefined };
  const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
  mounts.push(mounted);
  mounted.start();
  const q = <T extends Element>(sel: string): T => container.querySelector(sel) as T;
  const answer = (text: string): void => {
    const input = q<HTMLInputElement>('form[aria-label="Type your answer"] input');
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  return { mounted, container, q, answer, pause: q<HTMLButtonElement>('header [data-control="pause"]') };
}

const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(',').some((x) => x.trim() === selector)).map((m) => m[2]).join('\n');

describe('dockPriority', () => {
  const reference = (s: { manualPause: boolean; trackingLoss: boolean; hint: string | null }): DockMessage | null =>
    s.manualPause ? 'pause-card' : s.trackingLoss ? 'tracking-banner' : s.hint !== null && s.hint.trim() !== '' ? 'status-card' : null;

  it('puts the pause card over the tracking banner over the hint card, and says nothing when there is nothing to say', () => {
    expect(dockPriority({ manualPause: true, trackingLoss: true, hint: 'x' })).toBe('pause-card');
    expect(dockPriority({ manualPause: false, trackingLoss: true, hint: 'x' })).toBe('tracking-banner');
    expect(dockPriority({ manualPause: false, trackingLoss: false, hint: 'x' })).toBe('status-card');
    expect(dockPriority({ manualPause: false, trackingLoss: false, hint: null })).toBeNull();
    expect(dockPriority({ manualPause: false, trackingLoss: false, hint: '   ' })).toBeNull();
  });

  it('property: equals the reference for every combination, and is a pure function of its input', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.option(fc.string(), { nil: null }), (manualPause, trackingLoss, hint) => {
        const s = { manualPause, trackingLoss, hint };
        expect(dockPriority(s)).toBe(reference(s));
        expect(dockPriority(s)).toBe(dockPriority({ ...s }));
      }),
    );
  });
});

describe('P-M12: the dock sits below the work area, over nothing', () => {
  it('is after the camera box in the "You" panel, and holds the pause card, the tracking banner and the hint card', () => {
    const t = mount(() => ACTIVE);
    const dock = t.q<HTMLElement>('.bones-status-dock');
    expect(dock).not.toBeNull();
    expect(t.q<HTMLElement>('.bones-you-stack').compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dock.closest('.bones-you-panel')).not.toBeNull();
    for (const sel of ['.bones-overlay--dock', '.bones-pause-banner', '.bones-status-card']) {
      const el = t.q<HTMLElement>(sel);
      expect(el, sel).not.toBeNull();
      expect(dock.contains(el), sel).toBe(true);
      expect(el.closest('.bones-you-stack'), sel).toBeNull();
      expect(el.closest('figure.bones-board'), sel).toBeNull();
    }
  });

  it('CSS: none of the dock, the banner, the hint card or the pause card is positioned over anything', () => {
    for (const sel of ['.bones-status-dock', '.bones-pause-banner', '.bones-status-card', '.bones-overlay--dock', '.bones-overlay--dock .bones-overlay-card']) {
      const r = rule(sel);
      expect(r, sel).not.toBe('');
      expect(r, sel).not.toMatch(/position:\s*(absolute|fixed)/);
      expect(r, sel).not.toMatch(/\bz-index:\s*[1-9]/);
    }
  });
});

describe('P-M13: roles, size and colour', () => {
  it('the tracking banner keeps its status role, no dialog, no focus; its height is capped by the ratio against the viewport', () => {
    let gate = ACTIVE;
    const t = mount(() => gate);
    const before = document.activeElement;
    gate = PAUSED;
    t.mounted.sink.onGateEffect({ type: 'pause' }, PAUSED);
    const banner = t.q<HTMLElement>('.bones-pause-banner');
    expect(banner.dataset['open']).toBe('true');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.getAttribute('aria-live')).toBe('polite');
    expect(banner.hasAttribute('aria-modal')).toBe(false);
    expect(banner.querySelector('button, [tabindex]')).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(banner.style.getPropertyValue('--bones-pause-banner-max-ratio')).toBe(String(PAUSE_BANNER_MAX_HEIGHT_RATIO));
    expect(rule('.bones-pause-banner')).toMatch(/max-height:\s*calc\(var\(--bones-pause-banner-max-ratio/);
  });

  it('the hint card is a status region with a capped height and text of at least 16 px, shown for a mistake with no body part and cleared by the next result', () => {
    const t = mount(() => ACTIVE);
    const card = t.q<HTMLElement>('.bones-status-card');
    expect(card.getAttribute('role')).toBe('status');
    expect(card.getAttribute('aria-live')).toBe('polite');
    expect(card.style.getPropertyValue('--bones-status-card-max-ratio')).toBe(String(STATUS_CARD_MAX_HEIGHT_RATIO));
    expect(rule('.bones-status-card')).toMatch(/max-height:\s*calc\(var\(--bones-status-card-max-ratio/);
    const size = /font-size:\s*([\d.]+)rem/.exec(rule('.bones-status-card-text'));
    expect(Number(size?.[1])).toBeGreaterThanOrEqual(1); // 1rem is 16 px
    expect(card.dataset['open']).toBe('false');
    t.answer('rod');
    expect(card.dataset['open']).toBe('true');
    expect(card.textContent).toBe(HINT);
    expect(card.querySelector('button, [tabindex]')).toBeNull();
    t.answer('cat');
    expect(card.dataset['open']).toBe('false');
    expect(card.textContent).toBe('');
  });

  it('a mistake that names a part of the skeleton keeps the outline and the bubble and does not use the hint card', () => {
    const t = mount(() => ACTIVE);
    t.answer('hand');
    expect(t.q<HTMLElement>('.bones-status-card').dataset['open']).toBe('false');
  });

  it('the manual pause card is a labelled region with no backdrop and no danger colour; focus goes to Resume, Esc resumes, focus returns to Pause', () => {
    const t = mount(() => ACTIVE);
    t.pause.focus();
    t.pause.click();
    const card = t.q<HTMLElement>('.bones-overlay--dock .bones-overlay-card');
    expect((card.parentElement as HTMLElement).hidden).toBe(false);
    expect(card.getAttribute('role')).toBe('region');
    expect(card.hasAttribute('aria-modal')).toBe(false);
    expect(card.getAttribute('aria-labelledby')).not.toBeNull();
    expect(document.activeElement?.textContent).toContain('Resume');
    expect(card.querySelector('.bones-overlay-title')?.textContent).toBe('Paused');
    expect(card.outerHTML).not.toMatch(/danger/i);
    expect(rule('.bones-overlay--dock')).toMatch(/background:\s*transparent/);
    // The card does not trap Tab: it is not a dialog.
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect((card.parentElement as HTMLElement).hidden).toBe(true);
    expect(document.activeElement).toBe(t.pause);
  });

  it('only one message shows: a manual pause hides the tracking banner and the hint card', () => {
    let gate = ACTIVE;
    const t = mount(() => gate);
    t.answer('rod');
    gate = PAUSED;
    t.mounted.sink.onGateEffect({ type: 'pause' }, PAUSED);
    expect(t.q<HTMLElement>('.bones-pause-banner').dataset['open']).toBe('true'); // a tracking loss outranks the hint
    expect(t.q<HTMLElement>('.bones-status-card').dataset['open']).toBe('false');
    gate = ACTIVE;
    t.mounted.sink.onGateEffect({ type: 'resume' }, ACTIVE);
    expect(t.q<HTMLElement>('.bones-status-card').dataset['open']).toBe('true'); // it comes back when nothing outranks it
    t.pause.click();
    expect(t.q<HTMLElement>('.bones-overlay--dock').hidden).toBe(false);
    expect(t.q<HTMLElement>('.bones-pause-banner').dataset['open']).toBe('false');
    expect(t.q<HTMLElement>('.bones-status-card').dataset['open']).toBe('false');
  });
});

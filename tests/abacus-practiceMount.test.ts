// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../skeleton/gate/gate';
import type { Checker, CheckResult } from '../skeleton/types/judging';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import { extras } from '../apps/abacus/extras';

// Practice-test mode on the lesson screen (practice-test mode, Req 21.1, 21.2, 21.6, 21.7): the abacus's own panel, added through the Skeleton's `extras` hook.
// A fixture manifest and checker; no camera or network.

const ACTIVE: GateState = { phase: 'Active' };
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'answer', expected: 'x', actual: 'y', hint: 'try again' } };
const items: Item[] = ['cat', 'dog'].map((expected, i) => ({ id: `i${i}`, label: expected, pass: { consecutiveCorrect: 1 }, target: { expected } }));
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['s'], inputs: ['touch'], items, levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });
const wordChecker: Checker<never, 'transcript'> = { check: (input, target) => (input.text === (target as { expected: string }).expected ? { status: 'correct' } : MISTAKE) };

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

function mount(m: LessonManifest, search: string | undefined) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win: fakeWindow(search), doc: document, clock: { now: () => 0 } });
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration: { transcriptChecker: { checker: wordChecker as never, targetFor: (i: Item) => i.target }, extras } as unknown as AppRegistration,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const submit = (text: string): void => {
    const input = container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  return { mounted, container, submit, itemLine: () => container.querySelector('.bones-item-line')?.textContent ?? '' };
}

describe('practice-test mode on the lesson screen', () => {
  it('is absent, with no control and no text, unless the address has test=1', () => {
    for (const search of [undefined, '', '?test=0', '?Test=1', '?x=test=1'] as const) {
      const t = mount(manifest(), search);
      expect(t.container.querySelector('.bones-practice'), String(search)).toBeNull();
      expect(t.container.textContent?.toLowerCase()).not.toContain('practice test');
      expect(t.container.textContent).not.toContain('Download CSV');
      expect(t.container.textContent).not.toContain('Clear log');
    }
  });

  it('shows the tally and the three controls in the tools tray when it is on', () => {
    const t = mount(manifest(), '?test=1');
    const region = t.container.querySelector('.bones-practice') as HTMLElement;
    expect(region).not.toBeNull();
    expect(region.querySelector('h2')?.textContent).toBe('Practice test');
    expect(region.querySelector('[role="status"]')?.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
    expect([...region.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download CSV', 'Download JSON', 'Clear log']);
    // It is in the tools tray, not in either panel.
    expect(region.closest('.bones-tray')).not.toBeNull();
    expect(region.closest('.bones-panel')).toBeNull();
  });

  it('counts the results of typed answers and does not change how the lesson goes', () => {
    const on = mount(manifest(), '?test=1');
    const off = mount(manifest(), '');
    for (const t of [on, off]) {
      t.submit('dog');
      t.submit('cat');
      t.submit('nope');
      t.submit('dog');
    }
    expect(on.itemLine()).toBe(off.itemLine());
    expect(on.container.querySelector('.bones-recap-text')?.textContent ?? '').toBe(off.container.querySelector('.bones-recap-text')?.textContent ?? '');
    expect(on.container.querySelector('[role="alert"]')?.textContent ?? '').toBe(off.container.querySelector('[role="alert"]')?.textContent ?? '');
    const tally = on.container.querySelector('.bones-practice [role="status"]')?.textContent ?? '';
    expect(tally).toMatch(/^Attempts 4, Correct 2, Mistake 2, Uncertain 0$/);
  });

  it('leaves nothing behind when unmounted', () => {
    const t = mount(manifest(), '?test=1');
    t.mounted.unmount();
    mounts = [];
    expect(t.container.querySelector('.bones-practice')).toBeNull();
  });
});

// @vitest-environment jsdom
// lean-skeleton P68, P69, P70 (Req 6.1 to 6.5): the Tools tray holds only what still exists, an empty tray has no button, and the Phantom Abacus
// keys work with the tray closed. The real lesson screen and the real registered App; only the window and the clock are fake. It lives in the host
// `tests/` folder because it mounts the real App.
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import { createMotionStore } from '../skeleton/ambient/motion';
import type { GateState } from '../skeleton/gate/gate';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { Interpreter, InterpreterInput } from '../skeleton/types/judging';
import { button } from '../skeleton/ui/components/button';
import { toolsTray } from '../skeleton/ui/components/toolsTray';

const ACTIVE: GateState = { phase: 'Active' };

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('P68: the Tools toggle exists if and only if the tray has a tool', () => {
  it('P68: for any list of tools, including none, the toggle shows only with a tool; then it is collapsed, controls the panel, and Esc closes and gives focus back', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.stringMatching(/^[a-z]{1,8}$/), { maxLength: 6 }), (ids) => {
        document.body.innerHTML = '';
        const tray = toolsTray(document);
        document.body.append(tray.toggle, tray.panel);
        for (const id of ids) tray.add(id, button(document, { label: `Tool ${id}`, variant: 'secondary' }));
        expect(tray.size()).toBe(ids.length);
        expect(tray.toggle.hidden).toBe(ids.length === 0);
        if (ids.length === 0) return;
        expect(tray.toggle.getAttribute('aria-expanded')).toBe('false');
        expect(tray.panel.hidden).toBe(true);
        const controlled = document.getElementById(tray.toggle.getAttribute('aria-controls') ?? '');
        expect(controlled).toBe(tray.panel);
        tray.toggle.click();
        expect(tray.toggle.getAttribute('aria-expanded')).toBe('true');
        expect(tray.panel.hidden).toBe(false);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(tray.toggle.getAttribute('aria-expanded')).toBe('false');
        expect(tray.panel.hidden).toBe(true);
        expect(document.activeElement).toBe(tray.toggle);
      }),
    );
  });
});

function fakeWin(): Window & typeof globalThis {
  // Reduced motion, so no demonstration plays and every key goes straight to the board.
  const matchMedia = (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined });
  return { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, innerWidth: 1280, innerHeight: 720, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia } as unknown as Window & typeof globalThis;
}

function mountAbacus() {
  const reg = getAppRegistration('abacus');
  if (!reg?.interpreter) throw new Error('abacus is not registered');
  const base = reg.interpreter as Interpreter<unknown>;
  const events: string[] = [];
  const keys: string[] = [];
  const interpreter: Interpreter<unknown> = { ...base, step: (s, i: InterpreterInput) => { if (i.kind === 'key') keys.push(i.key); const r = base.step(s, i); events.push(...r.events.map((e) => e.type)); return r; } };
  const app = discoverRegistry().apps.find((a) => a.id === 'abacus');
  if (!app) throw new Error('no abacus manifest');
  const container = document.createElement('div');
  document.body.append(container);
  const mounted = createLessonMount({ win: fakeWin(), doc: document, clock: { now: () => 0 } })({
    app: { id: app.id, title: app.title, description: app.description, manifest: app.manifest, path: app.path },
    registration: { ...reg, interpreter } as never,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
    motion: createMotionStore({ reduced: true }),
  } as never);
  mounted.start();
  const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const value = (): string => container.querySelector('.bones-value-number')?.textContent ?? '';
  const tray = container.querySelector('.bones-tray') as HTMLElement;
  const toggle = container.querySelector('.bones-tray-toggle') as HTMLButtonElement;
  return { container, mounted, key, value, tray, toggle, events, keys };
}

describe('P69: the abacus tray holds only tools that still exist', () => {
  it('P69: the tray has the typed answer, the speed and the keyboard help, plus pause, motion, the captions log, start over and end; and no voice, language, air, pen or microphone entry', () => {
    const t = mountAbacus();
    const tools = [...t.tray.querySelectorAll<HTMLElement>('[data-tool]')].map((e) => e.dataset['tool']);
    expect(tools.sort()).toEqual(['captions', 'demo-controls', 'end', 'keys', 'motion', 'pause', 'retry', 'typed'].sort());
    expect(t.tray.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect([...t.tray.querySelectorAll('label')].some((l) => /^Speed/.test(l.textContent ?? '') && l.querySelector('select') !== null)).toBe(true);
    expect([...t.tray.querySelectorAll('button')].some((b) => /Keyboard help/.test(b.textContent ?? ''))).toBe(true);
    const text = t.tray.textContent ?? '';
    expect(text).not.toMatch(/voice|language|air mode|air pen|pen (up|down)|microphone|hold to talk|say your answer/i);
    expect(t.tray.querySelector('[data-tool="voice"], [data-tool="answer-talk"], [data-tool="air"], select[name="language"], input[name="question"]')).toBeNull();
    // The tray is not empty, so its toggle is shown, collapsed.
    expect(t.toggle.hidden).toBe(false);
    expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
    t.mounted.unmount();
  });
});

describe('P70: the abacus keys work with the tray closed', () => {
  it('P70: Up, Down, B, Left, Right, Backspace and Enter each do their job while the tray stays collapsed', () => {
    const t = mountAbacus();
    const closed = (): void => {
      expect(t.tray.hidden).toBe(true);
      expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
    };
    closed();
    expect(t.value()).toBe('0');
    t.key('ArrowUp'); // push a lower bead of the ones rod up to the beam
    closed();
    expect(t.value()).toBe('1');
    t.key('ArrowDown'); // pull it away
    expect(t.value()).toBe('0');
    t.key('b'); // move the top bead
    expect(t.value()).toBe('5');
    t.key('Backspace'); // start again
    expect(t.value()).toBe('0');
    // The first Problem uses the ones rod only, so Left and Right reach the board and keep it on that rod: the next Up still counts one.
    t.key('ArrowLeft');
    t.key('ArrowRight');
    expect(t.keys).toEqual(expect.arrayContaining(['ArrowLeft', 'ArrowRight']));
    t.key('ArrowUp');
    expect(t.value()).toBe('1');
    closed();
    t.key('Enter'); // check the answer
    expect(t.events).toContain('attempt-end-input');
    closed();
    t.mounted.unmount();
  });
});

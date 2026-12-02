// @vitest-environment jsdom
// screens-look task 5.4 and 5.5 (P17, P18, P19, P20, P22, P30): the Phantom Abacus screen at 1280x720 and 360x640, through the real shell, the real lesson
// screen and the real registered App. Only the camera device, the landmark models and the clock are fake. It lives in the host `tests/` folder because it
// mounts the real App. The must-not-appear texts are written here as plain strings from Felina's brief.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import { visibleWords } from '../skeleton/a11y/wordCount';
import { createMotionStore } from '../skeleton/ambient/motion';
import { LOOK_BAR_PX, LOOK_CHECK_PX, LOOK_PHONE_H_PX, LOOK_PHONE_W_PX, LOOK_WORD_LIMIT } from '../skeleton/constants';
import type { GateState } from '../skeleton/gate/gate';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell, type Shell, type ShellHost } from '../skeleton/shell/shell';
import { lookLayout } from '../skeleton/stage/lookLayout';
import type { Tracker } from '../skeleton/tracker/tracker';
import { primaryButtons } from '../skeleton/ui/components/button';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
// 1280x720: a common laptop, the size of Felina's brief. 360x640: a common small phone.
const LAPTOP = { w: 1280, h: 720 };
const PHONE = { w: LOOK_PHONE_W_PX, h: LOOK_PHONE_H_PX };

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function fakeWin(size: { w: number; h: number }): Window & typeof globalThis {
  return { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, innerWidth: size.w, innerHeight: size.h, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined } as unknown as Window & typeof globalThis;
}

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

function page(size = LAPTOP): { root: HTMLElement; lean: HTMLElement; shell: Shell } {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const tracker: Tracker = { launch: () => undefined, confirmCamera: async () => undefined, leave: () => undefined, state: () => ({ ...ACTIVE, phase: 'Calibrating' }) };
  const shell = createShell({
    doc: document,
    root,
    registry: discoverRegistry(),
    host: fakeHost('#/abacus'),
    motion: createMotionStore({ reduced: false }),
    frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined },
    createTracker: () => tracker,
    mountLesson: createLessonMount({ win: fakeWin(size), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null }),
  });
  return { root, lean: root.querySelector('.bones-lean') as HTMLElement, shell };
}

/** Is this node shown at rest: not hidden, not in a closed dialog or a closed tray, not text for screen readers only. */
function shown(n: Node): boolean {
  for (let e: Element | null = n.nodeType === 1 ? (n as Element) : n.parentElement; e; e = e.parentElement) {
    if (e.hasAttribute('hidden') || e.classList.contains('bones-sr-only')) return false;
    if (e.tagName === 'DIALOG' && !e.hasAttribute('open')) return false;
  }
  return true;
}
/** Every word the screen shows at rest, as one string. */
function shownText(root: Element): string {
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (shown(n) && (n.textContent ?? '').trim() !== '') out.push((n.textContent ?? '').trim());
  for (const e of root.querySelectorAll('[placeholder]')) if (shown(e)) out.push(e.getAttribute('placeholder') ?? '');
  return out.join(' ').replace(/\s+/g, ' ');
}
/** The controls the screen shows at rest. */
const shownControls = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, [role="switch"]')].filter(shown);
const nameOf = (e: HTMLElement): string => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();
const px = (v: string): number => Number(v.replace('px', ''));
const rectOf = (e: HTMLElement): { x: number; y: number; w: number; h: number } => ({ x: px(e.style.left), y: px(e.style.top), w: px(e.style.width), h: px(e.style.height) });

describe('Phantom Abacus: what must NOT appear (screens-look P17, Req 2.17)', () => {
  it('has none of the brief\'s list on the screen at rest', () => {
    const { lean, shell } = page();
    const text = shownText(lean);
    // The two cards "You" and "Bones shows you".
    expect(lean.querySelector('.bones-you-panel')).toBeNull();
    expect(lean.querySelector('.bones-demo-panel')).toBeNull();
    expect(text).not.toMatch(/\bBones shows you\b/);
    expect([...lean.querySelectorAll('h2, h3, .bones-panel-title')].filter(shown).map((e) => e.textContent?.trim())).not.toContain('You');
    // A second small abacus.
    expect(lean.querySelectorAll('figure.bones-board')).toHaveLength(1);
    expect(lean.querySelector('.bones-demo-view')).toBeNull();
    expect(lean.querySelector('canvas.bones-demo-canvas')).toBeNull();
    // Pen up, Done, Type your answer, Say your answer.
    for (const words of ['Pen up', 'Done', 'Type your answer', 'Say your answer']) {
      expect(text, words).not.toContain(words);
      expect(shownControls(lean).filter((e) => nameOf(e).includes(words)).map(nameOf), words).toEqual([]);
    }
    // The Start, Retry, Undo, Redo row; the step back, play, speed row.
    for (const re of [/^Start$/, /^Retry$/, /^Try again$/, /^Undo$/, /^Redo$/, /^Step back$/, /^Play$/, /speed/i]) {
      expect(shownControls(lean).filter((e) => re.test(nameOf(e))).map(nameOf), String(re)).toEqual([]);
    }
    // The keyboard key list, the disclaimer and the sources lines: not on the screen ...
    expect([...lean.querySelectorAll('.bones-key-hints')].filter(shown)).toEqual([]);
    expect(text).not.toMatch(/practice companion/i);
    expect(text).not.toMatch(/Kojima|How Bones knows/i);
    expect(text).not.toMatch(/ArrowUp|Backspace|Left and Right/);
    shell.destroy();
  });

  it('... and they are in the info sheet, which the info icon opens (P30)', () => {
    const { lean, shell } = page();
    const sheet = lean.querySelector('dialog.bones-sheet') as HTMLDialogElement;
    expect(sheet).not.toBeNull();
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(sheet.textContent).toMatch(/practice companion/i);
    expect(sheet.textContent).toMatch(/Kojima/);
    expect(sheet.querySelector('.bones-key-hints')?.textContent).toMatch(/Enter: check your answer/);
    const info = lean.querySelector('.bones-lean-bar [data-control="info"]') as HTMLButtonElement;
    info.click();
    expect(sheet.hasAttribute('open')).toBe(true);
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(info);
    shell.destroy();
  });
});

describe('Phantom Abacus: what the screen shows (screens-look P18, Req 2.2, 2.9, 2.11, 2.12, 2.24)', () => {
  it('has a 56 px top bar with the logo left and exactly four icon buttons right: sound, captions, info, back', () => {
    const { lean, shell } = page();
    const bar = lean.querySelector('.bones-lean-bar') as HTMLElement;
    expect(rectOf(bar).h).toBe(LOOK_BAR_PX);
    expect(bar.querySelector('.bones-brand svg')).not.toBeNull();
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((b) => b.dataset['control'])).toEqual(['sound', 'captions', 'info', 'back']);
    for (const b of buttons) {
      expect(nameOf(b).length, b.dataset['control']).toBeGreaterThan(0); // an accessible name
      expect(b.title.length, b.dataset['control']).toBeGreaterThan(0); // a tooltip
      expect(b.querySelector('.bones-btn-label')?.classList.contains('bones-sr-only'), b.dataset['control']).toBe(true); // icons only on screen
    }
    expect(bar.querySelector('[data-control="sound"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(bar.querySelector('[data-control="captions"]')?.getAttribute('aria-pressed')).toBe('true');
    shell.destroy();
  });

  it('has one board in the work, the value above it, one bubble, Bones about 220 px, one amber Check and the ask pill beside it', () => {
    const { lean, shell } = page();
    const work = lean.querySelector('.bones-lean-work') as HTMLElement;
    expect(work.querySelectorAll('figure.bones-board--look')).toHaveLength(1);
    const value = work.querySelector('.bones-value') as HTMLElement;
    expect(value.compareDocumentPosition(work.querySelector('figure.bones-board') as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(value.getAttribute('role')).toBe('status');
    expect(value.querySelector('.bones-value-number')?.textContent).toMatch(/^\d+$/);
    expect(lean.querySelectorAll('.bones-bubble')).toHaveLength(1);
    expect(lean.querySelector('.bones-lean-bubble')?.getAttribute('aria-live')).toBe('polite');
    expect(rectOf(lean.querySelector('.bones-lean-teacher') as HTMLElement).h).toBe(220);
    const primary = primaryButtons(lean).filter(shown);
    expect(primary).toHaveLength(1);
    expect(primary[0]?.querySelector('.bones-btn-label')?.textContent).toBe('Check');
    expect(primary[0]?.classList.contains('bones-look-check')).toBe(true);
    const action = lean.querySelector('.bones-lean-action') as HTMLElement;
    expect(action.contains(primary[0] as Node)).toBe(true);
    const pill = action.querySelector('.bones-free--pill input') as HTMLInputElement;
    expect(pill.getAttribute('placeholder')).toBe('Ask Bones a sum');
    expect(action.lastElementChild?.classList.contains('bones-tray-toggle')).toBe(true);
    expect(lean.querySelectorAll('.bones-tray-toggle')).toHaveLength(1);
    expect(lean.querySelector('.bones-tray-toggle')?.getAttribute('aria-expanded')).toBe('false');
    shell.destroy();
  });

  it('puts every slot at its lookLayout rectangle at 1280x720 (frame about 60% by 70%, Check row 88 px at the bottom)', () => {
    const { lean, shell } = page();
    const l = lookLayout(1280, 720);
    expect(rectOf(lean.querySelector('.bones-lean-work') as HTMLElement)).toEqual({ x: l.frame.x, y: l.readout.y, w: l.frame.w, h: l.labels.y + l.labels.h - l.readout.y });
    expect(rectOf(lean.querySelector('.bones-lean-bubble') as HTMLElement)).toEqual(l.bubble);
    expect(rectOf(lean.querySelector('.bones-lean-action') as HTMLElement)).toEqual(l.action);
    expect(l.action.h).toBeGreaterThanOrEqual(LOOK_CHECK_PX);
    expect(lean.classList.contains('bones-lean--look')).toBe(true);
    shell.destroy();
  });
});

describe('Phantom Abacus: the rod labels (screens-look Req 2.7)', () => {
  it('reads 100s, 10s, 1s from left to right under the frame, one short line each, on the laptop and the phone', () => {
    for (const size of [LAPTOP, PHONE]) {
      const { lean, shell } = page(size);
      const labels = [...lean.querySelectorAll<HTMLElement>('.bones-board--look .bones-board-label')];
      expect(labels).toHaveLength(3);
      // The labels list is laid out by CSS `order` (column 0, the ones, is the rightmost): read them in that order.
      const leftToRight = [...labels].sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((l) => l.querySelector('.bones-board-name')?.textContent);
      expect(leftToRight, `${size.w}x${size.h}`).toEqual(['100s', '10s', '1s']);
      expect(shownText(lean)).not.toMatch(/Rod \d/); // the long names are heard, not shown
      expect(lean.querySelector('canvas.bones-board-canvas')?.getAttribute('aria-label')).toContain('Rod 0: ones');
      shell.destroy();
    }
  });
});

describe('Phantom Abacus: the Tools tray holds the rest (screens-look P19, Req 2.12, 2.23)', () => {
  it('opens with voice, air mode, typed answer, speed and keyboard help; Esc closes it and gives focus back; it never covers the board', () => {
    const { lean, shell } = page();
    const toggle = lean.querySelector('.bones-tray-toggle') as HTMLButtonElement;
    const tray = lean.querySelector('.bones-tray') as HTMLElement;
    expect(tray.hidden).toBe(true);
    toggle.click();
    expect(tray.hidden).toBe(false);
    expect(tray.querySelector('[data-tool="voice"] button')).not.toBeNull();
    expect(tray.querySelector('[role="switch"]')?.textContent).toMatch(/Air mode/);
    expect(tray.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect([...tray.querySelectorAll('label')].some((l) => /^Speed/.test(l.textContent ?? '') && l.querySelector('select') !== null)).toBe(true);
    expect([...tray.querySelectorAll('button')].some((b) => /Keyboard help/.test(nameOf(b)))).toBe(true);
    const work = rectOf(lean.querySelector('.bones-lean-work') as HTMLElement);
    const t = rectOf(tray);
    const overlaps = Math.min(t.x + t.w, work.x + work.w) > Math.max(t.x, work.x) && Math.min(t.y + t.h, work.y + work.h) > Math.max(t.y, work.y);
    expect(overlaps).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tray.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
    shell.destroy();
  });

  it('Keyboard help in the tray opens the info sheet at its key list', () => {
    const { lean, shell } = page();
    (lean.querySelector('.bones-tray-toggle') as HTMLButtonElement).click();
    const keys = [...lean.querySelectorAll<HTMLButtonElement>('.bones-tray button')].find((b) => /Keyboard help/.test(nameOf(b))) as HTMLButtonElement;
    keys.click();
    expect(lean.querySelector('dialog.bones-sheet')?.hasAttribute('open')).toBe(true);
    shell.destroy();
  });
});

describe('Phantom Abacus: words at rest (screens-look P20, Req 2.19)', () => {
  for (const size of [LAPTOP, PHONE]) {
    it(`shows at most ${LOOK_WORD_LIMIT} words outside the speech bubble at ${size.w}x${size.h}`, () => {
      const { lean, shell } = page(size);
      const words = visibleWords(lean, '.bones-lean-bubble');
      expect(words, shownText(lean)).toBeLessThanOrEqual(LOOK_WORD_LIMIT);
      shell.destroy();
    });
  }
});

describe('Phantom Abacus: nothing scrolls (screens-look P22, Req 2.1, 2.22)', () => {
  const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel: string): string => {
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if ((m[1] as string).split(',').map((s) => s.trim()).includes(sel)) return m[2] as string;
    throw new Error(`no rule for ${sel}`);
  };

  it('the screen is one viewport tall with overflow hidden', () => {
    const r = rule('.bones-lean.bones-lean--look');
    expect(r).toContain('height: 100dvh');
    expect(r).toMatch(/overflow:\s*hidden/);
  });

  for (const size of [LAPTOP, PHONE]) {
    it(`every slot lies inside ${size.w}x${size.h}, with the tray closed and open`, () => {
      const { lean, shell } = page(size);
      const check = (): void => {
        for (const sel of ['.bones-lean-bar', '.bones-lean-work', '.bones-lean-teacher', '.bones-lean-bubble', '.bones-lean-action', '.bones-look-side', '.bones-tray']) {
          const r = rectOf(lean.querySelector(sel) as HTMLElement);
          expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= size.w && r.y + r.h <= size.h, `${sel} ${JSON.stringify(r)}`).toBe(true);
        }
      };
      check();
      (lean.querySelector('.bones-tray-toggle') as HTMLButtonElement).click();
      check();
      expect(lookLayout(size.w, size.h).scrolls).toBe(false);
      expect(lookLayout(size.w, size.h, true).scrolls).toBe(false);
      shell.destroy();
    });
  }
});

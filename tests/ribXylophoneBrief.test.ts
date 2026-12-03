// @vitest-environment jsdom
// P120 (rib-xylophone task 4): the brief's MUST NOT APPEAR list on the real screen, and the Hub with the flag on and off. jsdom has no layout and no stylesheet, so
// what it cannot see is read from the pure layout functions and the stylesheet text; "nothing scrolls" also needs a person's look (task 4.3).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../examples/rib-xylophone/index';
import { MAX_WORDS_OUTSIDE_BUBBLE } from '../examples/rib-xylophone/constants';
import { ribLayout } from '../examples/rib-xylophone/work/layout';
import { visibleWords } from '../skeleton/a11y/wordCount';
import { createMotionStore } from '../skeleton/ambient/motion';
import { LOOK_PHONE_H_PX, LOOK_PHONE_W_PX, LOOK_WORD_LIMIT } from '../skeleton/constants';
import type { GateState } from '../skeleton/gate/gate';
import { bundledManifests, discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel } from '../skeleton/shell/home';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell, type Shell, type ShellHost } from '../skeleton/shell/shell';
import { hubLayout } from '../skeleton/stage/hubLayout';
import { primaryButtons } from '../skeleton/ui/components/button';
import { mountRibScreen } from './fixtures/ribScreen';

const root = join(import.meta.dirname, '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const ACTIVE: GateState = { phase: 'Active' };
const LAPTOP = { w: 1280, h: 720 };
const PHONE = { w: LOOK_PHONE_W_PX, h: LOOK_PHONE_H_PX };
const lessonText = read('examples/rib-xylophone/lesson.json');
const extra = { '/examples/rib-xylophone/lesson.json': lessonText };

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const fakeWin = (size: { w: number; h: number }): Window & typeof globalThis =>
  ({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: () => 1, clearTimeout: () => undefined, clearInterval: () => undefined, innerWidth: size.w, innerHeight: size.h, crypto: { randomUUID: () => 'id' }, Blob, matchMedia: undefined }) as unknown as Window & typeof globalThis;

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

/** The Shell on the rib route, with the flag-on registry (the two apps and the example). */
function page(size = LAPTOP): { root: HTMLElement; lean: HTMLElement; shell: Shell } {
  document.body.innerHTML = '<div id="app"></div>';
  const rootEl = document.getElementById('app') as HTMLElement;
  const shell = createShell({
    doc: document,
    root: rootEl,
    registry: discoverRegistry(extra),
    host: fakeHost('#/rib-xylophone'),
    motion: createMotionStore({ reduced: false }),
    frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined },
    mountLesson: createLessonMount({ win: fakeWin(size), doc: document, clock: { now: () => 0 } }),
  });
  return { root: rootEl, lean: rootEl.querySelector('.bones-lean') as HTMLElement, shell };
}

function shown(n: Node): boolean {
  for (let e: Element | null = n.nodeType === 1 ? (n as Element) : n.parentElement; e; e = e.parentElement) {
    if (e.hasAttribute('hidden') || e.classList.contains('bones-sr-only') || e.getAttribute('aria-hidden') === 'true' || e.getAttribute('display') === 'none') return false;
    if (e.tagName === 'DIALOG' && !e.hasAttribute('open')) return false;
  }
  return true;
}
/** Every word the screen shows at rest, as one string. */
function shownText(el: Element): string {
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (shown(n) && (n.textContent ?? '').trim() !== '') out.push((n.textContent ?? '').trim());
  return out.join(' ').replace(/\s+/g, ' ');
}
const nameOf = (e: HTMLElement): string => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('P120: the words on the screen', () => {
  it('uses the Look bar word limit as its own', () => {
    expect(MAX_WORDS_OUTSIDE_BUBBLE).toBe(LOOK_WORD_LIMIT);
    expect(MAX_WORDS_OUTSIDE_BUBBLE).toBe(25);
  });

  for (const size of [LAPTOP, PHONE]) {
    it(`shows at most ${MAX_WORDS_OUTSIDE_BUBBLE} words outside the speech bubble at rest at ${size.w}x${size.h} (a bar number counts as a word)`, () => {
      const { lean, shell } = page(size);
      expect(lean.querySelectorAll('g.rib-bar')).toHaveLength(8);
      expect(visibleWords(lean, '.bones-lean-bubble'), shownText(lean)).toBeLessThanOrEqual(MAX_WORDS_OUTSIDE_BUBBLE);
      shell.destroy();
    });
  }

  it('still shows at most that many words with a mistake label up, during the demonstration, and under the result banner', () => {
    vi.useFakeTimers();
    const s = mountRibScreen();
    const words = (): number => visibleWords(s.container, '.bones-lean-bubble');
    const text = (): string => shownText(s.container);
    s.frames(4); // the demonstration is playing
    expect(words(), text()).toBeLessThanOrEqual(MAX_WORDS_OUTSIDE_BUBBLE);
    s.frames(40); // over
    expect(words(), text()).toBeLessThanOrEqual(MAX_WORDS_OUTSIDE_BUBBLE);
    s.key('1');
    s.key('2'); // wrong: bar 3 was next
    expect(s.q('g.rib-marked .rib-mark-label text')?.textContent).toBe('Try bar 3');
    expect(words(), text()).toBeLessThanOrEqual(MAX_WORDS_OUTSIDE_BUBBLE);
    s.frames(4);
    for (const n of [1, 3, 5, 3]) s.key(String(n));
    expect(s.q('svg.rib-board')?.classList.contains('rib-celebrate')).toBe(true);
    expect(words(), text()).toBeLessThanOrEqual(MAX_WORDS_OUTSIDE_BUBBLE);
    s.mounted.unmount();
  });
});

describe('P120: what must NOT appear', () => {
  it('no key list, no disclaimer, no source line, no second panel and no demonstration card on the screen', () => {
    const { lean, shell } = page();
    const text = shownText(lean);
    for (const re of [/1 to 8/, /Backspace/, /Enter:/, /Keyboard/i, /practice companion/i, /replacement for teachers/i, /original/i, /Bones shows you/, /How Bones knows/i]) expect(text, String(re)).not.toMatch(re);
    expect([...lean.querySelectorAll('.bones-key-hints')].filter(shown)).toEqual([]);
    expect(lean.querySelector('.bones-you-panel')).toBeNull();
    expect(lean.querySelector('.bones-demo-panel')).toBeNull();
    expect([...lean.querySelectorAll('.bones-panel')].filter(shown)).toEqual([]); // the pause card sits in the dock, closed, and covers nothing
    shell.destroy();
  });

  it('has no panel, background or border on the board or on any element between it and the stage', () => {
    const { lean, shell } = page();
    const board = lean.querySelector('svg.rib-board') as SVGElement;
    expect(board).not.toBeNull();
    for (let e: Element | null = board; e && e !== lean; e = e.parentElement) {
      expect(e.classList.contains('bones-panel'), e.className.toString()).toBe(false);
      const style = e.getAttribute('style') ?? '';
      expect(style, e.className.toString()).not.toMatch(/background|border|--bones-surface|grey|gray/i);
    }
    // And the stylesheets that reach those elements give them none (the Skeleton's work slot and work view, and the example's own sheet).
    const css = [read('skeleton/ui/look.css'), read('skeleton/ui/lean.css'), read('examples/rib-xylophone/work/board.css')].join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const selector of ['.bones-lean--look > .bones-lean-work', '.bones-lean-work .bones-work-view', '.bones-work-view > .rib-board', '.rib-board']) {
      const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(',').some((sel) => sel.trim() === selector));
      for (const [, , body] of rules) expect(body as string, selector).not.toMatch(/(?:^|[;\s])(?:background(?:-color)?|border(?:-\w+)?|box-shadow)\s*:[ \t]*(?!none\b|0\b|transparent\b)(?=\S)/);
    }
    shell.destroy();
  });

  it('has exactly one primary button, "Listen again", in the bottom row beside the Tools button, and no other step button', () => {
    const { lean, shell } = page();
    const primary = primaryButtons(lean).filter(shown);
    expect(primary).toHaveLength(1);
    expect(primary[0]?.querySelector('.bones-btn-label')?.textContent).toBe('Listen again');
    const action = lean.querySelector('.bones-lean-action') as HTMLElement;
    expect(action.contains(primary[0] as Node)).toBe(true);
    expect(action.lastElementChild?.classList.contains('bones-tray-toggle')).toBe(true);
    for (const re of [/^Check$/, /^Start$/, /^Start over$/, /^Try again$/, /^Retry$/, /^Undo$/, /^Redo$/, /^Done$/, /^Play$/, /^Step back$/]) {
      const controls = [...lean.querySelectorAll<HTMLElement>('button')].filter(shown).map(nameOf);
      expect(controls.filter((n) => re.test(n)), String(re)).toEqual([]);
    }
    shell.destroy();
  });

  it('the keys and the practice-companion line are in the info sheet, which the info icon opens and Esc closes', () => {
    const { lean, shell } = page();
    const sheet = lean.querySelector('dialog.bones-sheet') as HTMLDialogElement;
    expect(sheet).not.toBeNull();
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(sheet.textContent).toMatch(/1 to 8/);
    expect(sheet.textContent).toMatch(/practice companion/i);
    const info = lean.querySelector('.bones-lean-bar [data-control="info"]') as HTMLButtonElement;
    info.click();
    expect(sheet.hasAttribute('open')).toBe(true);
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(info);
    shell.destroy();
  });
});

describe('P120: the top bar, the tray and focus', () => {
  it('has four icon buttons on the right (sound, captions, info, back), each named, with a tooltip and a 44 px hit area, and no words on them', () => {
    const { lean, shell } = page();
    const bar = lean.querySelector('.bones-lean-bar') as HTMLElement;
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((b) => b.dataset['control'])).toEqual(['sound', 'captions', 'info', 'back']);
    for (const b of buttons) {
      expect(nameOf(b).length, b.dataset['control']).toBeGreaterThan(0);
      expect(b.title.length, b.dataset['control']).toBeGreaterThan(0);
      expect(b.querySelector('.bones-btn-label')?.classList.contains('bones-sr-only'), b.dataset['control']).toBe(true);
    }
    expect(read('skeleton/ui/look.css')).toMatch(/\.bones-topbar--icons \.bones-bar-control\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/);
    shell.destroy();
  });

  it('keeps pause, motion and the demonstration controls in the Tools tray, which is closed at the start and closes on Esc with focus given back', () => {
    const { lean, shell } = page();
    const toggle = lean.querySelector('.bones-tray-toggle') as HTMLButtonElement;
    const tray = lean.querySelector('.bones-tray') as HTMLElement;
    expect(tray.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBeTruthy();
    toggle.click();
    expect(tray.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const names = [...tray.querySelectorAll<HTMLElement>('button')].map(nameOf);
    expect(names.some((n) => /^Pause/.test(n))).toBe(true);
    expect(names.some((n) => /Motion/i.test(n))).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tray.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
    shell.destroy();
  });

  it('reaches every bar with the keyboard (Tab order: top bar, work, bubble, action) and gives each a name', () => {
    const { lean, shell } = page();
    const focusable = [...lean.querySelectorAll<HTMLElement>('button, [tabindex="0"]')].filter((e) => shown(e) && !e.closest('dialog'));
    const bars = focusable.filter((e) => e.classList.contains('rib-bar'));
    expect(bars.map(nameOf)).toEqual(Array.from({ length: 8 }, (_, i) => `Bar ${i + 1}`));
    const firstBar = focusable.indexOf(bars[0] as HTMLElement);
    const lastBar = focusable.indexOf(bars[7] as HTMLElement);
    const top = focusable.findIndex((e) => e.closest('.bones-lean-bar') !== null);
    const action = focusable.findIndex((e) => e.closest('.bones-lean-action') !== null);
    expect(top).toBeLessThan(firstBar);
    expect(lastBar).toBeLessThan(action);
    shell.destroy();
  });

  it('has a :focus-visible rule for a bar and for the Skeleton\'s controls, and the reduced-motion gate holds the rattle, the sweep and the shake', () => {
    const board = read('examples/rib-xylophone/work/board.css');
    expect(board).toMatch(/\.rib-bar:focus-visible/);
    expect(read('skeleton/ui/components.css')).toMatch(/:focus-visible/);
    // Every animation is inside the one gate: the example's sheet, and the Skeleton's rattle.
    for (const [name, css] of [['board.css', board], ['look.css', read('skeleton/ui/look.css')]] as const) {
      const gated = css.split('@media (prefers-reduced-motion: no-preference)');
      const outside = gated[0] as string;
      for (const word of ['bones-look-rattle', 'rib-sweep', 'rib-shake']) expect(outside, `${name}: ${word}`).not.toContain(word);
    }
    expect(board).toMatch(/html\[data-motion='on'\] \.rib-bar\.rib-shake/);
    expect(read('skeleton/ui/look.css')).toMatch(/html\[data-motion='on'\][^{]*bones-pose--rattle/);
    // Each animation lasts under the 2 s limit, and none flashes more than 3 times a second (one cycle in 450 ms).
    expect(board).toMatch(/rib-shake 450ms/);
    expect(board).toMatch(/rib-sweep 960ms/);
  });
});

describe('P120: the layout at the sizes of the brief', () => {
  it('puts Bones in the middle and large, the board across his chest and the one button at the foot at 1280x720', () => {
    const l = ribLayout({ vw: 1280, vh: 720, bubbleText: 'Your turn' });
    expect(l.slots.teacher.x + l.slots.teacher.w / 2).toBeCloseTo(640, -1);
    expect(l.slots.teacher.w).toBeGreaterThanOrEqual(200);
    expect(l.slots.work.x + l.slots.work.w / 2).toBeCloseTo(640, -1);
    expect(l.slots.action.y + l.slots.action.h).toBe(720);
  });

  it('never scrolls: every slot is inside the viewport, at the two sizes and at any size from 320x480 up', () => {
    fc.assert(fc.property(fc.integer({ min: 320, max: 2000 }), fc.integer({ min: 480, max: 1200 }), (vw, vh) => {
      const { slots } = ribLayout({ vw, vh, bubbleText: 'Try bar 3.' });
      for (const [name, r] of Object.entries(slots)) if (name !== 'tray') expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh, `${name} at ${vw}x${vh}`).toBe(true);
    }));
    const css = read('skeleton/ui/look.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.bones-lean--look\s*\{[^}]*overflow:\s*hidden/);
  });
});

describe('The Hub with the flag on and off (rib-xylophone Req 1.2, 1.9, 13.9)', () => {
  it('with the flag on shows three doors, the two apps first and unchanged, and with the flag off exactly the two-app Hub', () => {
    const off = buildHomeModel(discoverRegistry());
    const on = buildHomeModel(discoverRegistry(extra));
    expect(off.apps.map((a) => [a.id, a.title])).toEqual([['abacus', 'Phantom Abacus'], ['run', 'Photo Run']]);
    expect(on.apps.map((a) => a.id)).toEqual(['abacus', 'run', 'rib-xylophone']);
    expect(on.apps.slice(0, 2)).toEqual(off.apps);
    expect(on.featured?.id).toBe(off.featured?.id);
    expect(Object.keys(bundledManifests).every((p) => p.startsWith('/apps/'))).toBe(true);
    const third = on.apps[2]!;
    expect(third.title).toBe('Rib Xylophone');
    expect(third.icon).toBe('star');
    expect(third.audience).not.toBeNull();
  });

  it('draws the Hub with the flag on as three links in the Hub, the two app doors as before, and no scroll at either size', () => {
    for (const size of [LAPTOP, PHONE]) {
      document.body.innerHTML = '<div id="app"></div>';
      const rootEl = document.getElementById('app') as HTMLElement;
      const mk = (registry: ReturnType<typeof discoverRegistry>): { doors: string[]; shell: Shell } => {
        rootEl.replaceChildren();
        const shell = createShell({ doc: document, root: rootEl, registry, host: fakeHost('#/'), motion: createMotionStore({ reduced: false }), frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined }, mountLesson: createLessonMount({ win: fakeWin(size), doc: document, clock: { now: () => 0 } }) });
        return { doors: [...rootEl.querySelectorAll<HTMLAnchorElement>('a[href^="#/"]')].map((a) => a.getAttribute('href') as string).filter((h) => h !== '#/'), shell };
      };
      const off = mk(discoverRegistry());
      const offDoors = off.doors;
      off.shell.destroy();
      const on = mk(discoverRegistry(extra));
      expect(offDoors.filter((h) => /abacus|run/.test(h))).toEqual(['#/abacus', '#/run']);
      expect(on.doors.filter((h) => /abacus|run|rib/.test(h))).toEqual(['#/abacus', '#/run', '#/rib-xylophone']);
      expect(hubLayout(size.w, size.h, 3).scrolls, `${size.w}x${size.h}`).toBe(false);
      on.shell.destroy();
    }
  });
});

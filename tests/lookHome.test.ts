// @vitest-environment jsdom
// screens-look task 7.4 (P20, P24 to P30; Req 3): the Home screen with the real registry and the real manifests. The must-not-appear texts are written here
// as plain strings from Felina's brief. It lives in the host `tests/` folder because it reads the real Apps' manifests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { visibleWords } from '../skeleton/a11y/wordCount';
import type { FrameHost } from '../skeleton/ambient/layer';
import { bubbleRect } from '../skeleton/home/bonesPlay';
import { createMotionStore } from '../skeleton/ambient/motion';
import { AMBIENT_BOB_PX, AMBIENT_GHOST_SIZE_PX, LOOK_DOOR_H_PX, LOOK_DOOR_W_PX, LOOK_HOME_TEACHER_PX, LOOK_WORD_LIMIT } from '../skeleton/constants';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { ABOUT_LABEL, buildHomeModel, FOOTER_LINE, renderHome, type HomeView } from '../skeleton/shell/home';
import { hubLayout } from '../skeleton/stage/hubLayout';
import { primaryButtons } from '../skeleton/ui/components/button';
import { HOME_SUBLINE } from '../brand';
import { accessibleName } from './fixtures/accessibleName';

const LAPTOP = { w: 1280, h: 720 };
const PHONE = { w: 360, h: 640 };
let views: HomeView[] = [];
afterEach(() => {
  views.forEach((v) => v.destroy());
  views = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function setSize(size: { w: number; h: number }): void {
  const view = document.defaultView as Window;
  Object.defineProperty(view, 'innerWidth', { configurable: true, value: size.w });
  Object.defineProperty(view, 'innerHeight', { configurable: true, value: size.h });
}
function steppedFrames(): FrameHost & { run(n: number): void } {
  let queue: ((t: number) => void)[] = [];
  let t = 0;
  return {
    requestAnimationFrame: (cb) => (queue.push(cb), queue.length),
    cancelAnimationFrame: () => undefined,
    run(n) {
      for (let i = 0; i < n; i++) {
        const now = queue;
        queue = [];
        t += 50;
        now.forEach((cb) => cb(t));
      }
    },
  };
}
function hub(size = LAPTOP, o: { frames?: FrameHost; onSelectApp?: (id: string) => void } = {}) {
  setSize(size);
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const reg = discoverRegistry();
  const view = renderHome(document, root, buildHomeModel(reg, () => false, HOME_SUBLINE), { onSelectApp: (id) => o.onSelectApp?.(id), onAuthorMode: () => undefined }, {
    motion: createMotionStore({ reduced: false }), frames: o.frames ?? { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined },
  });
  views.push(view);
  return { root, reg };
}
const px = (v: string): number => Number(v.replace('px', ''));
const rectOf = (e: HTMLElement) => ({ x: px(e.style.left), y: px(e.style.top), w: px(e.style.width), h: px(e.style.height) });
function shownText(root: Element): string {
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    let shown = true;
    for (let e: Element | null = n.parentElement; e; e = e.parentElement) if (e.hasAttribute('hidden') || e.classList.contains('bones-sr-only') || (e.tagName === 'DIALOG' && !e.hasAttribute('open'))) shown = false;
    if (shown && (n.textContent ?? '').trim() !== '') out.push((n.textContent ?? '').trim());
  }
  return out.join(' ');
}

describe('the Home screen: what must NOT appear (P24, Req 3.7, 3.15)', () => {
  it('has no "Make your own lesson", no door for a hidden App, no paragraph, no disclaimer on the screen, no camera control and no load error', () => {
    const { root, reg } = hub();
    const text = shownText(root);
    expect(text).not.toMatch(/Make your own lesson/);
    for (const a of reg.apps.filter((x) => x.manifest.hidden === true)) {
      expect(root.querySelector(`[data-app="${a.id}"]`), a.id).toBeNull();
      expect(text, a.id).not.toContain(a.title);
    }
    expect(text).not.toMatch(/Bones Sign/);
    expect([...root.querySelectorAll('p')].filter((p) => p.closest('dialog') === null)).toEqual([]);
    expect(text).not.toContain(FOOTER_LINE);
    expect(text).not.toMatch(/practice companion/i);
    expect(root.querySelector('video, [role="switch"]')).toBeNull();
    expect(text).not.toMatch(/could not be loaded|failed to load/i);
    expect(primaryButtons(root)).toEqual([]);
  });
});

describe('the Home screen: what it shows (P25, Req 3.2 to 3.6, 3.10, 3.14)', () => {
  it('has the title in the display font, the one line, the night scene with a schoolhouse, Bones about 260 px waving, and two doors', () => {
    const { root } = hub();
    const h1 = root.querySelector('h1.bones-hub-title') as HTMLElement;
    expect(h1.textContent).toBe('Ghost Tuition');
    expect(document.activeElement).toBe(h1);
    expect(root.querySelector('.bones-hub-line')?.textContent).toBe('Bones shows you. You try. The help fades.');
    // home-alive: the scene is five decorative layers, and the larger crooked schoolhouse (with its bell) is one of them.
    const scene = root.querySelector('.bones-home-scene') as HTMLElement;
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    for (const part of ['.bones-home-moon', '.bones-home-hill', '.bones-home-fog', '.bones-home-schoolhouse .bones-home-bell']) expect(scene.querySelector(part), part).not.toBeNull();
    expect(root.querySelector('.bones-hub-school')).toBeNull();
    const teacher = root.querySelector('.bones-hub-teacher') as HTMLElement;
    expect(rectOf(teacher).h).toBe(LOOK_HOME_TEACHER_PX);
    expect(teacher.querySelector('svg [data-pose="wave"]')).not.toBeNull();
    // home-alive: the teacher box holds Bones' button; the drawing inside it is the decorative part.
    expect(teacher.querySelector('button')?.getAttribute('aria-label')).toBe('Bones, activate for a trick');
    expect(teacher.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('has exactly two doors, Phantom Abacus then Photo Run, each one focusable link to its route, named by its title, 360 by 300 at 1280x720', () => {
    const { root } = hub();
    const doors = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')];
    expect(doors.map((d) => accessibleName(d))).toEqual(['Phantom Abacus', 'Photo Run']);
    expect(doors.map((d) => d.getAttribute('href'))).toEqual(['#/abacus', '#/run']);
    for (const d of doors) {
      const r = rectOf(d.parentElement as HTMLElement);
      expect([r.w, r.h]).toEqual([LOOK_DOOR_W_PX, LOOK_DOOR_H_PX]);
      expect(d.tabIndex).toBe(0);
    }
    // The two doors side by side.
    const [a, b] = doors.map((d) => rectOf(d.parentElement as HTMLElement));
    expect(a?.y).toBe(b?.y);
    expect((a?.x ?? 0) + (a?.w ?? 0)).toBeLessThan(b?.x ?? 0);
  });

  it('opens a door with one click (Enter on a link is a click)', () => {
    // home-alive: with motion the door first zooms into its doorway (at most 600 ms), then the app opens.
    vi.useFakeTimers();
    const opened: string[] = [];
    const { root } = hub(LAPTOP, { onSelectApp: (id) => void opened.push(id) });
    (root.querySelector('a.bones-door[data-app="run"]') as HTMLAnchorElement).click();
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(600);
    expect(opened).toEqual(['run']);
    vi.useRealTimers();
  });

  it('has the live pictures on the doors: a counter board and a road with a sticker, both decorative (P27)', () => {
    const { root } = hub();
    const board = root.querySelector('a[data-app="abacus"] .bones-door-art--board') as SVGElement;
    const road = root.querySelector('a[data-app="run"] .bones-door-art--road') as SVGElement;
    expect(board.getAttribute('aria-hidden')).toBe('true');
    expect(road.getAttribute('aria-hidden')).toBe('true');
    expect(board.querySelectorAll('.bones-door-counter--tick').length).toBeGreaterThan(0);
    expect(road.querySelector('.bones-door-sticker')).not.toBeNull();
    expect(root.querySelector('canvas')).toBeNull(); // no game canvas on the Hub
  });

  it('makes each entry a door: a doorway inside the frame and the name on a plaque (fix A1)', () => {
    const { root } = hub();
    for (const d of root.querySelectorAll('a.bones-door')) {
      expect(d.children[0]?.classList.contains('bones-door-inside')).toBe(true);
      expect(d.querySelector('.bones-door-inside .bones-door-art')).not.toBeNull();
      expect(d.querySelector(':scope > .bones-door-plaque')?.textContent).toBe(accessibleName(d as HTMLElement));
    }
  });

  it('has one small About link in a corner that opens the info sheet with the one disclaimer (P30)', () => {
    const { root } = hub();
    const about = root.querySelector('.bones-hub-about') as HTMLButtonElement;
    expect(about.textContent).toBe(ABOUT_LABEL);
    const r = rectOf(about);
    expect(r.x + r.w).toBeGreaterThan(LAPTOP.w - 200);
    expect(r.y + r.h).toBeGreaterThan(LAPTOP.h - 80);
    const sheet = root.querySelector('dialog.bones-sheet') as HTMLDialogElement;
    expect(sheet.hasAttribute('open')).toBe(false);
    about.click();
    expect(sheet.hasAttribute('open')).toBe(true);
    expect(sheet.textContent).toContain(FOOTER_LINE);
  });
});

describe('the Home screen: words and scroll (P20, P22; Req 3.1, 3.8, 3.9)', () => {
  for (const size of [LAPTOP, PHONE]) {
    it(`shows at most ${LOOK_WORD_LIMIT} words and every slot lies inside ${size.w}x${size.h}`, () => {
      const { root } = hub(size);
      expect(visibleWords(root.querySelector('.bones-hub') as Element), shownText(root)).toBeLessThanOrEqual(LOOK_WORD_LIMIT);
      for (const sel of ['.bones-hub-bar', '.bones-hub-title', '.bones-hub-line', '.bones-hub-teacher', '.bones-hub-about', '.bones-hub-door-item']) {
        for (const e of root.querySelectorAll<HTMLElement>(sel)) {
          const r = rectOf(e);
          expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= size.w && r.y + r.h <= size.h, `${sel} ${JSON.stringify(r)}`).toBe(true);
        }
      }
    });
  }

  it('the layout fits every size: inside the screen, nothing overlapping, and the doors are never smaller than a tap', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 1920 }), fc.integer({ min: 480, max: 1080 }), (w, h) => {
        const l = hubLayout(w, h);
        expect(l.scrolls).toBe(false);
        const parts = [l.title, l.line, l.teacher, l.about, ...l.doors, ...(l.school ? [l.school] : [])];
        const overlap = (a: typeof l.title, b: typeof l.title): boolean => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) expect(overlap(parts[i] as typeof l.title, parts[j] as typeof l.title), `${w}x${h} ${i}/${j}`).toBe(false);
        for (const d of l.doors) expect(Math.min(d.w, d.h)).toBeGreaterThanOrEqual(44);
      }),
    );
  });

  for (const size of [LAPTOP, { w: 1485, h: 812 }]) {
    it(`at ${size.w}x${size.h} the crooked schoolhouse is whole on screen, left of Bones, and behind nothing (fix A3)`, () => {
      const l = hubLayout(size.w, size.h);
      const s = l.school;
      expect(s).not.toBeNull();
      if (!s) return;
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeGreaterThan(l.line.y + l.line.h);
      expect(s.x + s.w).toBeLessThanOrEqual(l.teacher.x); // never behind Bones
      expect(s.y + s.h).toBeLessThanOrEqual(size.h);
      expect(s.h).toBeGreaterThanOrEqual(120); // big enough to read as a house
    });
  }

  it('on a phone the layout reserves no schoolhouse slot, and the scene (which holds the schoolhouse) is still behind the screen', () => {
    expect(hubLayout(PHONE.w, PHONE.h).school).toBeNull();
    expect(hub(PHONE).root.querySelector('.bones-home-scene .bones-home-schoolhouse')).not.toBeNull();
  });

  it('the stylesheet makes the Hub one screen with overflow hidden', () => {
    const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.bones-hub \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('height: 100dvh');
    expect(rule).toMatch(/overflow:\s*hidden/);
  });
});

describe('hover and focus, and reduced motion (P28, P16; Req 3.6, 3.11, 3.12, 3.16)', () => {
  const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('a door lifts and glows on hover and on focus, with a 3 px ring, and no outline is removed without one', () => {
    const lift = /\.bones-door:hover,\s*\.bones-door:focus-visible \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(lift).toMatch(/transform:\s*translateY\(-6px\)/);
    expect(lift).toMatch(/box-shadow:[^;]*glow/);
    expect(/\}\s*\.bones-door:focus-visible \{([^}]*)\}/.exec(css)?.[1]).toMatch(/outline: var\(--bones-focus-width\)/);
    expect(css).not.toMatch(/outline:\s*none/);
  });

  it('a door is an arched wooden frame with warm light, not a bordered panel (fix A1)', () => {
    const door = /\}\s*\.bones-door \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(door).toContain('border-radius: var(--bones-radius-arch)');
    expect(door).toMatch(/background: linear-gradient\([^;]*--bones-wood-dark[^;]*--bones-wood-light/);
    expect(door).toContain('box-shadow: var(--bones-glow-warm)');
    expect(door).not.toMatch(/(^|\s)border:/);
    expect(door).not.toContain('--bones-surface');
    const inside = /\.bones-door-inside \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(inside).toContain('border-radius: var(--bones-radius-arch)');
    expect(inside).toContain('background: var(--bones-bg)');
    expect(/\.bones-door-plaque \{([^}]*)\}/.exec(css)?.[1]).toContain('background: var(--bones-brass)');
    const lift = /\.bones-door:hover,\s*\.bones-door:focus-visible \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(lift).toContain('var(--bones-glow-warm-strong)');
  });

  it('the lift has no transition and the pictures do not move unless motion is allowed: every transition and animation is behind the gate', () => {
    const gate = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const before = css.slice(0, gate);
    expect(before).not.toMatch(/transition:|animation:/);
    for (const m of css.slice(gate).matchAll(/([^{}]+)\{[^{}]*(?:transition|animation):[^{}]*\}/g)) expect((m[1] as string).trim()).toMatch(/^html\[data-motion='on'\]/);
    // Loops are slow: 3 s or longer.
    for (const m of css.matchAll(/animation:\s*[a-z-]+\s+(\d+)ms[^;]*infinite/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(3000);
  });
});

describe('ghosts on the Hub keep off the title, Bones, the doors and the About link (P29, Req 3.13)', () => {
  for (const size of [LAPTOP, { w: 1485, h: 812 }]) {
    it(`at ${size.w}x${size.h}, there are 2 or 3 and none overlaps over 400 frames`, () => {
      const frames = steppedFrames();
      const { root } = hub(size, { frames });
      const l = hubLayout(size.w, size.h);
      const keep = [l.bar, l.title, l.line, l.teacher, l.about, ...l.doors, bubbleRect(size.w, size.h, l.wide, l.teacher, l.doors[0] ?? null, l.about)];
      const ghosts = (): { x: number; y: number; w: number; h: number }[] =>
        [...root.querySelectorAll<HTMLElement>('.bones-home-ghost')].filter((g) => g.style.display !== 'none').map((g) => {
          const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(g.style.transform);
          return { x: Number(m?.[1]) - AMBIENT_BOB_PX, y: Number(m?.[2]) - AMBIENT_BOB_PX, w: AMBIENT_GHOST_SIZE_PX + 2 * AMBIENT_BOB_PX, h: AMBIENT_GHOST_SIZE_PX + 2 * AMBIENT_BOB_PX };
        });
      const n = root.querySelectorAll('.bones-home-ghost').length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
      const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
      let seen = 0;
      for (let step = 0; step <= 400; step += 20) {
        for (const g of ghosts()) {
          seen++;
          for (const r of keep) expect(overlap(g, r), `frame ${step}`).toBe(false);
        }
        frames.run(20);
      }
      expect(seen).toBeGreaterThan(0);
    });
  }
});

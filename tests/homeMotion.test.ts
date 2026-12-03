// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessibleName } from './fixtures/accessibleName';
import { createMotionStore } from '../skeleton/ambient/motion';
import { HOME_ARRIVAL_MS, HOME_ARRIVAL_STORAGE_KEY, HOME_FPS_WINDOW_MS } from '../skeleton/constants';
import type { HomeSound } from '../skeleton/home/homeSound';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, renderHome, type HomeView } from '../skeleton/shell/home';

/** The Tab order of the Home (the brief): Bones, both doors left to right, the bell, the Motion toggle, the sound toggle, About. Nothing else is focusable. */
const HOME_TAB_ORDER = ['bones', 'door:1', 'door:2', 'bell', 'motion', 'sound', 'about'] as const;

let view: HomeView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  try {
    delete (document as { visibilityState?: string }).visibilityState;
  } catch {
    // The own property goes away; the prototype getter is back.
  }
});

function memory(): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function soundStub() {
  const calls: string[] = [];
  let on = false;
  const sound: HomeSound = {
    openGate: () => void calls.push('gate'),
    setOn: (v) => ((on = v), void calls.push(`on:${v}`)),
    isOn: () => on,
    play: (c) => void calls.push(`play:${c}`),
    suspend: () => void calls.push('suspend'),
    resume: () => void calls.push('resume'),
    destroy: () => void calls.push('destroy'),
  };
  return { sound, calls };
}
/** A frame host the test steps by hand with its own clock; `requests()` counts every frame asked for. */
function frames() {
  let pending: ((t: number) => void) | null = null;
  let id = 0;
  let requests = 0;
  let t = 1000;
  return {
    host: {
      requestAnimationFrame: (cb: (t: number) => void): number => {
        pending = cb;
        requests += 1;
        return ++id;
      },
      cancelAnimationFrame: (): void => void (pending = null),
    },
    step(ms: number, times = 1): void {
      for (let i = 0; i < times; i += 1) {
        t += ms;
        const cb = pending;
        pending = null;
        cb?.(t);
      }
    },
    pending: (): boolean => pending !== null,
    requests: (): number => requests,
  };
}
function setVisibility(state: 'hidden' | 'visible'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

interface Rig {
  root: HTMLElement;
  motion: ReturnType<typeof createMotionStore>;
  f: ReturnType<typeof frames>;
  calls: string[];
  storage: ReturnType<typeof memory>;
  hub: () => HTMLElement;
  door: (id: string) => HTMLAnchorElement;
}
function rig(o: { reduced?: boolean; storage?: ReturnType<typeof memory>; random?: () => number } = {}): Rig {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const motion = createMotionStore({ reduced: o.reduced ?? false });
  const f = frames();
  const { sound, calls } = soundStub();
  const storage = o.storage ?? memory();
  view = renderHome(document, root, buildHomeModel(discoverRegistry()), { onSelectApp: () => undefined }, { motion, frames: f.host, sound, storage, random: o.random ?? (() => 0.6) });
  return { root, motion, f, calls, storage, hub: () => root.querySelector('.bones-hub') as HTMLElement, door: (id) => root.querySelector(`a.bones-door[data-app="${id}"]`) as HTMLAnchorElement };
}

describe('the arrival (P25; Req 6.2 to 6.6)', () => {
  it('the title is one label, "Ghost Tuition", with 12 letters drawn one by one and hidden from screen readers, with delays that grow', () => {
    const r = rig();
    const h1 = r.root.querySelector('h1.bones-hub-title') as HTMLElement;
    expect(h1.getAttribute('aria-label')).toBe('Ghost Tuition');
    expect(h1.textContent).toBe('Ghost Tuition');
    const letters = [...h1.querySelectorAll<HTMLElement>('.bones-hub-title-letter')];
    expect(letters).toHaveLength(12);
    for (const l of [...letters, ...h1.querySelectorAll('.bones-hub-title-space')]) expect(l.getAttribute('aria-hidden')).toBe('true');
    const delays = letters.map((l) => Number.parseFloat(l.style.animationDelay));
    delays.forEach((d, i) => {
      if (i > 0) expect(d).toBeGreaterThan(delays[i - 1] as number);
    });
    expect(delays[0]).toBe(0);
    expect(delays[11]).toBeLessThan(900);
  });

  it('runs on the first load of a visit: the letters drop, the lanterns are dark and light at 1200 and 1350 ms, and it is all over by about 1.5 s', () => {
    vi.useFakeTimers();
    const r = rig();
    const lanterns = [...r.root.querySelectorAll<HTMLElement>('.bones-door-lantern')];
    expect(lanterns).toHaveLength(2);
    expect(r.hub().dataset['arrival']).toBe('running');
    expect(lanterns.map((l) => l.dataset['lit'])).toEqual(['false', 'false']);
    vi.advanceTimersByTime(1199);
    expect(lanterns.map((l) => l.dataset['lit'])).toEqual(['false', 'false']);
    vi.advanceTimersByTime(1);
    expect(lanterns.map((l) => l.dataset['lit'])).toEqual(['true', 'false']);
    vi.advanceTimersByTime(150);
    expect(lanterns.map((l) => l.dataset['lit'])).toEqual(['true', 'true']);
    expect(r.hub().dataset['arrival']).toBe('running');
    vi.advanceTimersByTime(HOME_ARRIVAL_MS - 1350);
    expect(r.hub().dataset['arrival']).toBeUndefined();
    expect(HOME_ARRIVAL_MS).toBeGreaterThanOrEqual(1200);
    expect(HOME_ARRIVAL_MS).toBeLessThanOrEqual(1800);
  });

  it('never blocks anything: while it runs the title has focus and Bones, both doors, the bell and About are present and focusable', () => {
    vi.useFakeTimers();
    const r = rig();
    expect(r.hub().dataset['arrival']).toBe('running');
    expect(document.activeElement).toBe(r.root.querySelector('h1'));
    for (const sel of ['button.bones-hub-bones', 'a.bones-door[data-app="abacus"]', 'a.bones-door[data-app="run"]', 'button.bones-home-bell-button', '.bones-hub-about']) {
      const el = r.root.querySelector<HTMLElement>(sel);
      expect(el, sel).not.toBeNull();
      expect(el?.tabIndex, sel).toBe(0);
      el?.focus();
      expect(document.activeElement, sel).toBe(el);
    }
  });

  it('runs once per visit: a second Hub in the same visit (the back button) shows the final state at once, and a new visit runs it again', () => {
    vi.useFakeTimers();
    const first = rig();
    expect(first.hub().dataset['arrival']).toBe('running');
    expect(first.storage.data.has(HOME_ARRIVAL_STORAGE_KEY)).toBe(true);
    view?.destroy();
    const second = rig({ storage: first.storage });
    expect(second.hub().dataset['arrival']).toBeUndefined();
    expect([...second.root.querySelectorAll<HTMLElement>('.bones-door-lantern')].map((l) => l.dataset['lit'])).toEqual(['true', 'true']);
    view?.destroy();
    expect(rig().hub().dataset['arrival']).toBe('running');
  });

  it('with Reduced motion or Motion off there is no arrival, the final state shows at once, and the visit is still marked', () => {
    const a = rig({ reduced: true });
    expect(a.hub().dataset['arrival']).toBeUndefined();
    expect(a.storage.data.has(HOME_ARRIVAL_STORAGE_KEY)).toBe(true);
    view?.destroy();
    document.body.innerHTML = '<div id="app"></div>';
    const motion = createMotionStore({ reduced: false });
    motion.setUser(false);
    const root = document.getElementById('app') as HTMLElement;
    const storage = memory();
    view = renderHome(document, root, buildHomeModel(discoverRegistry()), { onSelectApp: () => undefined }, { motion, frames: frames().host, sound: soundStub().sound, storage });
    expect(root.querySelector('.bones-hub')?.getAttribute('data-arrival')).toBeNull();
    expect([...root.querySelectorAll<HTMLElement>('.bones-door-lantern')].every((l) => l.dataset['lit'] === 'true')).toBe(true);
  });

  it('turning motion off during the arrival ends it at once with everything in its final place', () => {
    vi.useFakeTimers();
    const r = rig();
    vi.advanceTimersByTime(300);
    r.motion.setUser(false);
    expect(r.hub().dataset['arrival']).toBeUndefined();
    expect([...r.root.querySelectorAll<HTMLElement>('.bones-door-lantern')].every((l) => l.dataset['lit'] === 'true')).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the sound gate and the toggle on the Hub (P26 wiring, Req 7)', () => {
  it('opens the gate on the first pointer press or key, once, and not before', () => {
    const r = rig();
    expect(r.calls).not.toContain('gate');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(r.calls.filter((c) => c === 'gate')).toHaveLength(1);
    const k = rig();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(k.calls.filter((c) => c === 'gate')).toHaveLength(1);
  });

  it('has a sound toggle that is off, pressed state and icon change together, and focus stays on it', () => {
    const r = rig();
    const toggle = r.root.querySelector('[data-control="ambience"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(accessibleName(toggle)).toBe('Sound');
    const iconOff = toggle.querySelector('svg')?.innerHTML;
    toggle.focus();
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(r.calls).toContain('on:true');
    expect(toggle.querySelector('svg')?.innerHTML).not.toBe(iconOff);
    expect(document.activeElement).toBe(toggle);
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(r.calls).toContain('on:false');
  });

  it('asks for the creak when a door opens, the rattle on a trick, the pop on a ghost and the bell on the bell', () => {
    const r = rig({ random: () => 0.4 });
    r.door('abacus').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(r.calls).toContain('play:creak');
    (r.root.querySelector('button.bones-hub-bones') as HTMLButtonElement).click();
    expect(r.calls).toContain('play:rattle');
    (r.root.querySelector('.bones-home-ghost') as HTMLElement).click();
    expect(r.calls).toContain('play:pop');
    (r.root.querySelector('button.bones-home-bell-button') as HTMLButtonElement).click();
    expect(r.calls).toContain('play:bell');
  });
});

describe('the one loop, the hidden tab and the performance governor (P36 mounted, P37; Req 11)', () => {
  it('runs exactly one frame request per frame', () => {
    const r = rig();
    expect(r.f.requests()).toBe(1);
    for (let i = 1; i <= 8; i += 1) {
      r.f.step(16);
      expect(r.f.requests()).toBe(1 + i);
      expect(r.f.pending()).toBe(true);
    }
  });

  it('hidden: cancels the loop, pauses every CSS animation and suspends the sound; visible: restores all three', () => {
    const r = rig();
    r.f.step(16, 3);
    setVisibility('hidden');
    expect(r.f.pending()).toBe(false);
    expect(r.root.classList.contains('bones-home-paused')).toBe(true);
    expect(r.calls).toContain('suspend');
    const asked = r.f.requests();
    r.f.step(16, 5);
    expect(r.f.requests()).toBe(asked);
    setVisibility('visible');
    expect(r.f.pending()).toBe(true);
    expect(r.root.classList.contains('bones-home-paused')).toBe(false);
    expect(r.calls.filter((c) => c === 'resume').length).toBeGreaterThanOrEqual(1);
    const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/home.css'), 'utf8');
    expect(css).toMatch(/\.bones-home-paused \*[^{]*\{[^}]*animation-play-state:\s*paused/);
  });

  it('turns ambient motion off when frames stay under 20 fps for 2 s, and the Motion toggle brings it back', () => {
    const r = rig();
    expect(r.root.dataset['motion']).toBe('on');
    r.f.step(100, Math.ceil(HOME_FPS_WINDOW_MS / 100) + 3);
    expect(r.root.dataset['motion']).toBe('off');
    expect(r.f.pending()).toBe(false);
    r.motion.setUser(false);
    r.motion.setUser(true);
    expect(r.root.dataset['motion']).toBe('on');
    expect(r.f.pending()).toBe(true);
  });

  it('does not turn motion off for fast frames', () => {
    const r = rig();
    r.f.step(16, 400);
    expect(r.root.dataset['motion']).toBe('on');
  });
});

describe('motion off across the Home (P31, P32; Req 9)', () => {
  for (const how of ['the device asks for less motion', 'the Motion toggle is off'] as const) {
    it(`when ${how}: the root says off, there is no arrival, no frame is scheduled, and the layers stay at zero`, () => {
      document.body.innerHTML = '<div id="app"></div>';
      const root = document.getElementById('app') as HTMLElement;
      const motion = createMotionStore({ reduced: how.startsWith('the device') });
      if (how.startsWith('the Motion')) motion.setUser(false);
      const f = frames();
      view = renderHome(document, root, buildHomeModel(discoverRegistry()), { onSelectApp: () => undefined }, { motion, frames: f.host, sound: soundStub().sound, storage: memory(), random: () => 0.1 });
      expect(root.dataset['motion']).toBe('off');
      expect(root.querySelector('.bones-hub')?.getAttribute('data-arrival')).toBeNull();
      expect(f.pending()).toBe(false);
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
      f.step(16, 5);
      for (const l of root.querySelectorAll<SVGElement>('.bones-home-layer')) expect(l.style.transform).toBe('translate3d(0px, 0px, 0)');
      // Bones' click still says its line and starts no trick.
      const bones = root.querySelector('button.bones-hub-bones') as HTMLButtonElement;
      bones.click();
      expect(root.querySelector('.bones-hub-bubble')?.textContent).not.toBe('');
      expect(bones.dataset['trick']).toBeUndefined();
      // The door still opens to 30 degrees, at once.
      const door = root.querySelector('a.bones-door') as HTMLAnchorElement;
      door.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      expect(door.style.getPropertyValue('--door-angle')).toBe('30deg');
    });
  }

  it('turning motion back on, with the device allowing it, starts the loop again without a reload', () => {
    const r = rig();
    r.motion.setUser(false);
    expect(r.root.dataset['motion']).toBe('off');
    expect(r.f.pending()).toBe(false);
    r.motion.setUser(true);
    expect(r.root.dataset['motion']).toBe('on');
    expect(r.f.pending()).toBe(true);
  });

  it('every animation and every transition in the Home stylesheet is under html[data-motion="on"]', () => {
    const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/home.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let seen = 0;
    for (const m of css.matchAll(/([^{}]+)\{[^{}]*?(?:^|[;\s])(?:animation|transition):[^;}]*[;}]/g)) {
      const sel = (m[1] as string).trim();
      seen += 1;
      if (sel.startsWith('@')) continue;
      // The reduce block turns every animation off (`animation: none`); everything else must name the gate.
      if (/animation:\s*none/.test(m[0])) continue;
      expect(sel, sel).toMatch(/html\[data-motion='on'\]/);
    }
    expect(seen).toBeGreaterThan(15);
  });
});

describe('keyboard and focus (P34, P35; Req 10)', () => {
  const tabbables = (root: HTMLElement): HTMLElement[] =>
    [...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].filter((e) => e.tabIndex >= 0 && e.closest('dialog') === null && !(e as HTMLButtonElement).disabled);
  const stopOf = (e: HTMLElement): string => {
    if (e.matches('.bones-hub-bones')) return 'bones';
    if (e.matches('a.bones-door')) return `door:${[...document.querySelectorAll('a.bones-door')].indexOf(e) + 1}`;
    if (e.matches('.bones-home-bell-button')) return 'bell';
    if (e.matches('[data-control="motion"]')) return 'motion';
    if (e.matches('[data-control="ambience"]')) return 'sound';
    if (e.matches('.bones-hub-about')) return 'about';
    return `unexpected:${e.outerHTML.slice(0, 60)}`;
  };

  it('P34: Tab visits Bones, door 1, door 2, the bell, the Motion toggle, the sound toggle and About, in that order, and nothing else', () => {
    const r = rig();
    expect(tabbables(r.root).map(stopOf)).toEqual([...HOME_TAB_ORDER]);
    // Doors are in left to right order.
    const lefts = [...r.root.querySelectorAll<HTMLElement>('a.bones-door')].map((d) => d.closest('li')?.style.left ?? '');
    expect(lefts.map((l) => Number.parseFloat(l))).toEqual([...lefts.map((l) => Number.parseFloat(l))].sort((a, b) => a - b));
  });

  it('P34: ghosts, pumpkins and the scene take no Tab focus, and no element has a positive tabindex', () => {
    const r = rig();
    for (const sel of ['.bones-home-ghost', '.bones-home-pumpkin', '.bones-home-scene', '.bones-home-scene *']) {
      for (const e of r.root.querySelectorAll<HTMLElement | SVGElement>(sel)) expect((e as HTMLElement).tabIndex, sel).toBeLessThan(0);
    }
    for (const e of r.root.querySelectorAll('[tabindex]')) expect(Number(e.getAttribute('tabindex'))).toBeLessThanOrEqual(0);
  });

  it('P35: every control has an accessible name, the toggles use aria-pressed, and the hit areas are at least 44 px', () => {
    const r = rig();
    for (const e of tabbables(r.root)) expect(accessibleName(e), e.outerHTML.slice(0, 80)).not.toBe('');
    for (const sel of ['[data-control="motion"]', '[data-control="ambience"]']) expect(r.root.querySelector(sel)?.hasAttribute('aria-pressed'), sel).toBe(true);
    const home = readFileSync(join(import.meta.dirname, '../skeleton/ui/home.css'), 'utf8');
    const look = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8');
    expect(home).toMatch(/\.bones-hub-bones\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px/);
    expect(look).toMatch(/\.bones-topbar--icons \.bones-bar-control\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/);
    expect(look).toMatch(/\.bones-hub > \.bones-hub-about\s*\{[^}]*min-height:\s*44px/);
    const bell = r.root.querySelector('.bones-home-bell-wrap') as HTMLElement;
    expect(Number.parseFloat(bell.style.width)).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(bell.style.height)).toBeGreaterThanOrEqual(44);
  });

  it('P35: the visible focus ring is the 3 px --focus-ring outline with a 3 px offset on everything in the Hub, and nothing removes an outline without a replacement', () => {
    const look = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const home = readFileSync(join(import.meta.dirname, '../skeleton/ui/home.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const tokens = readFileSync(join(import.meta.dirname, '../skeleton/ui/tokens.css'), 'utf8');
    expect(look).toMatch(/\.bones-hub :focus-visible\s*\{[^}]*outline:\s*var\(--bones-focus-width\) solid var\(--bones-focus-color\);[^}]*outline-offset:\s*var\(--bones-focus-offset\)/);
    expect(tokens).toMatch(/--bones-focus-width:\s*3px/);
    expect(tokens).toMatch(/--bones-focus-offset:\s*3px/);
    expect(home).not.toMatch(/outline:\s*(none|0)\b/);
    // Bones, the doors, the bell and the toggles all sit inside .bones-hub, so the one rule covers them.
    const r = rig();
    for (const sel of ['button.bones-hub-bones', 'a.bones-door', 'button.bones-home-bell-button', '[data-control="motion"]', '[data-control="ambience"]', '.bones-hub-about']) expect(r.root.querySelector(sel)?.closest('.bones-hub'), sel).not.toBeNull();
  });
});

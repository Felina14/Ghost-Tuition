// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_BELL_RING_MS, HOME_DING_TEXT_MS } from '../constants';
import { sceneLayers } from '../ui/sceneLayers';
import { createBell } from './pumpkinsBell';

function gateOf(initial = true) {
  let allowed = initial;
  const fns = new Set<(a: boolean) => void>();
  return {
    allowed: () => allowed,
    subscribe: (fn: (a: boolean) => void) => {
      fns.add(fn);
      return () => void fns.delete(fn);
    },
    set(a: boolean) {
      allowed = a;
      fns.forEach((fn) => fn(a));
    },
  };
}
function make(allowed = true) {
  const scene = sceneLayers(document);
  document.body.append(scene.root);
  const gate = gateOf(allowed);
  const rings: number[] = [];
  const bellEl = scene.root.querySelector('.bones-home-bell') as Element;
  const bell = createBell({ doc: document, gate, bell: bellEl, onRing: () => void rings.push(1) });
  bell.place({ x: 113, y: 426 });
  document.body.append(bell.element);
  return { bell, bellEl, gate, rings };
}
const css = readFileSync(join(import.meta.dirname, '../ui/home.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the bell (P30; Req 8.3 to 8.5)', () => {
  it('is one button named "Ring the bell", at least 44 px square, centred where it is placed', () => {
    const { bell } = make();
    expect(bell.button.tagName).toBe('BUTTON');
    expect(bell.button.getAttribute('aria-label')).toBe('Ring the bell');
    expect(bell.rect().w).toBeGreaterThanOrEqual(44);
    expect(bell.rect().h).toBeGreaterThanOrEqual(44);
    expect(bell.rect().x + bell.rect().w / 2).toBe(113);
    expect(bell.rect().y + bell.rect().h / 2).toBe(426);
  });

  it('rings on click (Enter and Space click a button): the drawn bell swings for HOME_BELL_RING_MS, a sound is asked for, and a second click while it swings does nothing', () => {
    vi.useFakeTimers();
    const { bell, bellEl, rings } = make();
    bell.button.click();
    expect(rings).toHaveLength(1);
    expect(bellEl.classList.contains('bones-home-bell--ring')).toBe(true);
    expect(bell.ringing()).toBe(true);
    bell.button.click();
    expect(rings).toHaveLength(1);
    vi.advanceTimersByTime(HOME_BELL_RING_MS);
    expect(bellEl.classList.contains('bones-home-bell--ring')).toBe(false);
    expect(bell.ringing()).toBe(false);
    bell.button.click();
    expect(rings).toHaveLength(2);
  });

  it('with motion off it shows a fixed tilt and the text "Ding" for 1 s instead of a swing', () => {
    vi.useFakeTimers();
    const { bell, bellEl } = make(false);
    bell.button.click();
    expect(bellEl.classList.contains('bones-home-bell--ring')).toBe(false);
    expect(bellEl.classList.contains('bones-home-bell--tilt')).toBe(true);
    const ding = bell.element.querySelector('.bones-home-ding') as HTMLElement;
    expect(ding.textContent).toBe('Ding');
    expect(ding.getAttribute('aria-live')).toBe('polite');
    vi.advanceTimersByTime(HOME_DING_TEXT_MS - 1);
    expect(ding.textContent).toBe('Ding');
    vi.advanceTimersByTime(1);
    expect(ding.textContent).toBe('');
    expect(bellEl.classList.contains('bones-home-bell--tilt')).toBe(false);
  });

  it('stops swinging when motion goes off', () => {
    vi.useFakeTimers();
    const { bell, bellEl, gate } = make();
    bell.button.click();
    gate.set(false);
    expect(bellEl.classList.contains('bones-home-bell--ring')).toBe(false);
    expect(bell.ringing()).toBe(false);
  });
});

describe('the pumpkins (P30; Req 8.2, 9.3)', () => {
  it('a pumpkin under the pointer gets a larger glow, a halo and a brighter fill, in the stylesheet, by shape and not colour alone', () => {
    const base = /\.bones-home-pumpkin\s*\{[^}]*drop-shadow\(0 0 (\d+)px/.exec(css);
    const hover = /\.bones-home-pumpkin:hover\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    const glow = /drop-shadow\(0 0 (\d+)px/.exec(hover);
    expect(Number(base?.[1])).toBeGreaterThan(0);
    expect(Number(glow?.[1])).toBeGreaterThan(Number(base?.[1]));
    expect(Number(glow?.[1])).toBeLessThanOrEqual(12);
    expect(hover).toMatch(/brightness\(1\.[1-9]/);
    expect(css).toMatch(/\.bones-home-pumpkin:hover \.bones-home-pumpkin-halo\s*\{[^}]*opacity:\s*0\.[1-9]/);
  });

  it('every pumpkin has a halo that is invisible until hover, and can be reached by the pointer', () => {
    const { root } = sceneLayers(document);
    const pumpkins = [...root.querySelectorAll('.bones-home-pumpkin')];
    expect(pumpkins.length).toBeGreaterThanOrEqual(3);
    for (const p of pumpkins) expect(p.querySelector('.bones-home-pumpkin-halo')?.getAttribute('style')).toContain('opacity: 0');
    expect(css).toMatch(/\.bones-home-pumpkin\s*\{[^}]*pointer-events:\s*auto/);
  });

  it('the hover changes at once: no transition anywhere on pumpkin, bell or Bones outside the motion gate', () => {
    expect(css).not.toMatch(/\.bones-home-pumpkin[^{]*\{[^}]*transition/);
    const gate = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(css.slice(0, gate)).not.toMatch(/transition\s*:/);
  });
});

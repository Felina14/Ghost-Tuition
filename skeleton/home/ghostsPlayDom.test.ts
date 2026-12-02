// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_GHOST_POP_MS } from '../constants';
import type { Rect } from '../stage/rect';
import { createGhostField } from './ghostsPlay';

const BOUNDS: Rect = { x: 0, y: 0, w: 1280, h: 720 };
/** The doors, Bones and the title of the 1280x720 Hub, roughly, as keep-out rectangles. */
const KEEP: Rect[] = [
  { x: 0, y: 56, w: 1280, h: 120 },
  { x: 212, y: 365, w: 220, h: 225 },
  { x: 456, y: 290, w: 360, h: 300 },
  { x: 864, y: 290, w: 360, h: 300 },
];
const EPS = 1e-6;
const overlaps = (a: Rect, b: Rect): boolean => a.x + a.w > b.x + EPS && b.x + b.w > a.x + EPS && a.y + a.h > b.y + EPS && b.y + b.h > a.y + EPS;

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function setup(allowed = true, seed = 3) {
  const flag = { allowed };
  const pops: number[] = [];
  const field = createGhostField({ doc: document, random: lcg(seed), gate: { allowed: () => flag.allowed }, count: 3, seed: 1, onPop: () => void pops.push(1) });
  field.setBounds(BOUNDS);
  field.setKeepOut(KEEP);
  document.body.append(field.element);
  const ghosts = (): HTMLElement[] => [...field.element.querySelectorAll<HTMLElement>('.bones-home-ghost')];
  const where = (el: HTMLElement): { x: number; y: number } => {
    const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(el.style.transform);
    return { x: Number(m?.[1]), y: Number(m?.[2]) };
  };
  return { field, flag, pops, ghosts, where };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the Home ghosts (P14, P15, P16; Req 4)', () => {
  it('has 2 to 4 ghosts at rest, none inside a keep-out rectangle, and the layer itself never takes the pointer', () => {
    const { field, ghosts, where } = setup();
    expect(field.count()).toBeGreaterThanOrEqual(2);
    expect(field.count()).toBeLessThanOrEqual(4);
    expect(ghosts()).toHaveLength(field.count());
    for (const g of ghosts()) {
      const p = where(g);
      for (const k of KEEP) expect(overlaps({ x: p.x, y: p.y, w: 40, h: 40 }, k)).toBe(false);
      expect(g.getAttribute('aria-hidden')).toBe('true');
      expect(g.tabIndex).toBe(-1);
    }
    expect(field.element.querySelector('[tabindex], a, button')).toBeNull();
  });

  it('P14: a click pops the ghost with "boo" in a live region and a puff, and after the pop a new ghost fades in at another place', () => {
    vi.useFakeTimers();
    const { field, ghosts, where, pops } = setup();
    const target = ghosts()[0] as HTMLElement;
    const old = where(target);
    target.click();
    expect(pops).toHaveLength(1);
    expect(field.count()).toBe(2);
    expect(field.element.contains(target)).toBe(false);
    expect(field.element.querySelector('[role="status"]')?.textContent).toBe('boo');
    expect(field.element.querySelector('.bones-home-puff .bones-home-boo')?.textContent).toBe('boo');
    expect(field.element.querySelectorAll('.bones-home-puff')).toHaveLength(1);
    vi.advanceTimersByTime(HOME_GHOST_POP_MS - 1);
    expect(field.count()).toBe(2);
    vi.advanceTimersByTime(1);
    expect(field.count()).toBe(3);
    expect(field.element.querySelectorAll('.bones-home-puff')).toHaveLength(0);
    const fresh = ghosts().filter((g) => g.classList.contains('bones-home-ghost--new'));
    expect(fresh).toHaveLength(1);
    expect(where(fresh[0] as HTMLElement)).not.toEqual(old);
    for (const k of KEEP) expect(overlaps({ ...where(fresh[0] as HTMLElement), w: 40, h: 40 }, k)).toBe(false);
  });

  it('P14: popping every ghost again and again keeps the count between 2 and 4 once each pop is done, and a ghost popping is not clicked twice', () => {
    vi.useFakeTimers();
    const { field, ghosts, pops } = setup();
    for (let i = 0; i < 12; i += 1) {
      const g = ghosts()[0] as HTMLElement;
      g.click();
      g.click(); // already removed: a second click does nothing
      vi.advanceTimersByTime(HOME_GHOST_POP_MS);
      expect(field.count()).toBeGreaterThanOrEqual(2);
      expect(field.count()).toBeLessThanOrEqual(4);
    }
    expect(pops).toHaveLength(12);
  });

  it('P15: a new ghost never lands in a keep-out rectangle, for many seeds', () => {
    vi.useFakeTimers();
    for (let seed = 1; seed <= 30; seed += 1) {
      const { field, ghosts, where } = setup(true, seed);
      (ghosts()[0] as HTMLElement).click();
      vi.advanceTimersByTime(HOME_GHOST_POP_MS);
      for (const g of ghosts()) for (const k of KEEP) expect(overlaps({ ...where(g), w: 40, h: 40 }, k), `seed ${seed}`).toBe(false);
      field.destroy();
      document.body.innerHTML = '';
    }
  });

  it('P16: with motion off the ghosts do not flee or drift, and a click replaces the ghost at once with no fade class', () => {
    vi.useFakeTimers();
    const { field, flag, ghosts, where } = setup(false);
    const before = ghosts().map(where);
    field.step(500, before[0] as { x: number; y: number });
    expect(ghosts().map(where)).toEqual(before);
    (ghosts()[0] as HTMLElement).click();
    expect(field.count()).toBe(3);
    expect(ghosts().some((g) => g.classList.contains('bones-home-ghost--new'))).toBe(false);
    // The puff and the word stay a moment so the pop is still seen.
    expect(field.element.querySelector('.bones-home-boo')?.textContent).toBe('boo');
    vi.advanceTimersByTime(HOME_GHOST_POP_MS);
    expect(field.element.querySelector('.bones-home-puff')).toBeNull();
    expect(flag.allowed).toBe(false);
  });

  it('with motion on, a ghost slips away from the pointer, and never into a keep-out rectangle', () => {
    const { field, ghosts, where } = setup(true);
    const g = ghosts()[0] as HTMLElement;
    const start = where(g);
    // The pointer right on top of the ghost.
    const pointer = { x: start.x + 20, y: start.y + 20 };
    for (let i = 0; i < 30; i += 1) {
      field.step(33, pointer);
      for (const gg of ghosts()) for (const k of KEEP) expect(overlaps({ ...where(gg), w: 40, h: 40 }, k)).toBe(false);
    }
    const end = where(g);
    expect(Math.hypot(end.x + 20 - pointer.x, end.y + 20 - pointer.y)).toBeGreaterThan(Math.hypot(start.x + 20 - pointer.x, start.y + 20 - pointer.y));
  });
});

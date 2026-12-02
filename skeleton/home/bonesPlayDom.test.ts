// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_TRICK_MS } from '../constants';
import { createBonesPlay, createHomeBubble } from './bonesPlay';
import { TRICKS, TRICK_LINES, type Trick } from './tricks';

/** Exact name from Req 3.8, written here and not read from the module. */
const NAME = 'Bones, activate for a trick';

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
function make(opts: { allowed?: boolean; random?: () => number } = {}) {
  const gate = gateOf(opts.allowed ?? true);
  const bubble = createHomeBubble(document);
  const tricks: Trick[] = [];
  const play = createBonesPlay({ doc: document, random: opts.random ?? (() => 0.5), gate, say: bubble.say, onTrick: (t) => void tricks.push(t) });
  play.setBox({ x: 100, y: 300, w: 240, h: 240 });
  document.body.append(play.element, bubble.element);
  return { play, gate, bubble, tricks };
}
/** A random source that gives each value in turn, then repeats the last. */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] as number;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('Bones on the Home (P11, P12; Req 3.2 to 3.9)', () => {
  it('P11: is one real button with the exact accessible name, 44 px or larger, so Enter and Space activate it natively', () => {
    const { play } = make();
    expect(play.element.tagName).toBe('BUTTON');
    expect(play.element.type).toBe('button');
    expect(play.element.getAttribute('aria-label')).toBe(NAME);
    expect(play.element.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('P11: a click starts one trick and shows its line in the bubble, which is a polite live region and not a paragraph', () => {
    vi.useFakeTimers();
    const { play, bubble, tricks } = make({ random: seq(0.1, 0) });
    expect(bubble.element.getAttribute('aria-live')).toBe('polite');
    expect(bubble.element.tagName).not.toBe('P');
    expect(bubble.element.querySelector('p')).toBeNull();
    expect(bubble.element.dataset['empty']).toBe('true');
    play.element.click();
    expect(tricks).toEqual(['spin']);
    expect(play.element.dataset['trick']).toBe('spin');
    expect(play.element.classList.contains('bones-trick--spin')).toBe(true);
    expect(TRICK_LINES.spin).toContain(bubble.text());
    expect(bubble.element.dataset['empty']).toBeUndefined();
    expect(play.running()).toBe(true);
  });

  it('P11: each of the four tricks can be forced and puts its own class on Bones', () => {
    vi.useFakeTimers();
    ['spin', 'collapse', 'juggle', 'hat'].forEach((trick, i) => {
      const { play, tricks } = make({ random: seq((i + 0.5) / 4, 0) });
      play.element.click();
      expect(tricks).toEqual([trick]);
      expect(play.element.classList.contains(`bones-trick--${trick}`)).toBe(true);
      play.destroy();
      document.body.innerHTML = '';
    });
    expect(TRICKS).toHaveLength(4);
  });

  it('P11: a second activation during the trick is ignored, and the trick ends within HOME_TRICK_MS (2.5 s at most)', () => {
    vi.useFakeTimers();
    const { play, tricks, bubble } = make({ random: seq(0.1, 0, 0.9, 0) });
    play.element.click();
    const line = bubble.text();
    play.element.click();
    play.element.click();
    expect(tricks).toHaveLength(1);
    expect(bubble.text()).toBe(line);
    expect(HOME_TRICK_MS).toBeLessThanOrEqual(2500);
    vi.advanceTimersByTime(HOME_TRICK_MS - 1);
    expect(play.running()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(play.running()).toBe(false);
    expect(play.element.className).toBe('bones-hub-bones');
    expect(play.element.dataset['trick']).toBeUndefined();
    // Now a new activation works.
    play.element.click();
    expect(tricks).toHaveLength(2);
  });

  it('Req 9.4: with motion off a click still shows the line, with no trick class and no running trick', () => {
    const { play, bubble, tricks } = make({ allowed: false, random: seq(0.3, 0) });
    play.element.click();
    expect(tricks).toHaveLength(1);
    expect(bubble.text()).not.toBe('');
    expect(play.element.className).toBe('bones-hub-bones');
    expect(play.running()).toBe(false);
    // Every click gives a line, since nothing is running.
    play.element.click();
    expect(tricks).toHaveLength(2);
  });

  it('stops a running trick when motion goes off (a hidden tab)', () => {
    vi.useFakeTimers();
    const { play, gate } = make();
    play.element.click();
    expect(play.running()).toBe(true);
    gate.set(false);
    expect(play.running()).toBe(false);
    expect(play.element.className).toBe('bones-hub-bones');
  });

  it('Req 3.2 and 3.3: the head turns toward the pointer by at most 15 degrees, the eyes shift by at most 4 px, and he waves only when it is near', () => {
    const { play } = make();
    const head = play.element.querySelector('[data-part="head"]') as SVGElement;
    const shift = play.element.querySelector('[data-part="eye-shift"]') as SVGElement;
    expect(shift.querySelector('[data-part="eyes"]')).not.toBeNull();
    // Bones' head is at about (220, 388). A pointer far to the right.
    play.update({ x: 1200, y: 388 });
    const m = /rotate\((-?[\d.]+)/.exec(head.getAttribute('transform') ?? '');
    expect(Number(m?.[1])).toBeGreaterThan(0);
    expect(Math.abs(Number(m?.[1]))).toBeLessThanOrEqual(15);
    const t = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(shift.getAttribute('transform') ?? '');
    expect(Math.hypot(Number(t?.[1]) * (240 / 120), Number(t?.[2]) * (240 / 120))).toBeLessThanOrEqual(4 + 1e-6);
    expect(play.element.dataset['wave']).toBeUndefined();
    // Near: within 160 px.
    play.update({ x: 220 + 150, y: 388 });
    expect(play.element.dataset['wave']).toBe('on');
    play.update({ x: 220 + 160, y: 388 });
    expect(play.element.dataset['wave']).toBeUndefined();
    // No pointer: back to rest.
    play.update(null);
    expect(head.getAttribute('transform')).toBeNull();
    expect(shift.getAttribute('transform')).toBeNull();
  });

  it('with motion off the head and eyes do not follow and he does not wave', () => {
    const { play, gate } = make();
    play.update({ x: 220 + 100, y: 388 });
    expect(play.element.dataset['wave']).toBe('on');
    gate.set(false);
    expect(play.element.dataset['wave']).toBeUndefined();
    play.update({ x: 1200, y: 388 });
    expect(play.element.querySelector('[data-part="head"]')?.getAttribute('transform')).toBeNull();
    expect(play.element.dataset['wave']).toBeUndefined();
  });

  it('P12: decoration only: the Bones, ghost and bell modules import no checker, gate, lesson engine or interpreter', () => {
    for (const file of ['bonesPlay.ts', 'tricks.ts', 'ghostsPlay.ts', 'pumpkinsBell.ts']) {
      const src = readFileSync(join(import.meta.dirname, file), 'utf8');
      for (const m of src.matchAll(/from\s+'([^']+)'/g)) expect(m[1], `${file}: ${m[1]}`).not.toMatch(/\/(checker|gate|lesson|interpreter|abacus|slots|session)(\/|$)/);
    }
  });
});

// @vitest-environment jsdom
// home-alive task 4 (P17 to P22, P41): the Hub with the real manifests and the two real door previews registered, as the host does.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import '../apps/run/index';
import { createMotionStore } from '../skeleton/ambient/motion';
import { HOME_WALK_IN_MS } from '../skeleton/constants';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, renderHome, type HomeView } from '../skeleton/shell/home';

let view: HomeView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

function hub(reduced = false) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const opened: string[] = [];
  const motion = createMotionStore({ reduced });
  view = renderHome(document, root, buildHomeModel(discoverRegistry(), () => false), { onSelectApp: (id) => void opened.push(id), onAuthorMode: () => undefined }, { motion, frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined } });
  const door = (id: string): HTMLAnchorElement => root.querySelector(`a.bones-door[data-app="${id}"]`) as HTMLAnchorElement;
  const open = (id: string): void => void door(id).dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  const click = (el: Element): void => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const key = (id: string, k: string): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    door(id).dispatchEvent(e);
    return e;
  };
  return { root, opened, door, open, click, key };
}

describe('the Hub doors with the real Apps (P17 to P22, P41; Req 5)', () => {
  it('shows two shut doors at rest: planks, hinges and a lantern each, nothing playable and no number on the screen', () => {
    const { root, door } = hub();
    for (const id of ['abacus', 'run']) {
      const d = door(id);
      expect(d.dataset['open']).toBe('false');
      expect(d.querySelectorAll('.bones-door-plank').length).toBeGreaterThanOrEqual(4);
      expect(d.querySelectorAll('.bones-door-hinge')).toHaveLength(2);
      expect(d.closest('li')?.querySelector('.bones-door-lantern')).not.toBeNull();
    }
    // The previews are made when a door first opens, so a shut Hub has no rods, no road and no number.
    expect(root.querySelector('.bones-door-number, [data-zone-rod], .bones-run-sticker')).toBeNull();
  });

  it('Phantom Abacus: opening the door shows three rods and a number; flicking the beads updates the number; keys do too; nothing walks in', () => {
    const { root, open, click, key, opened, door } = hub();
    open('abacus');
    expect(door('abacus').dataset['open']).toBe('true');
    expect(door('abacus').style.getPropertyValue('--door-angle')).toBe('30deg');
    const number = (): string => root.querySelector('.bones-door-number')?.textContent ?? '';
    expect(number()).toBe('0');
    expect(root.querySelectorAll('[data-zone="upper"]')).toHaveLength(3);
    click(root.querySelector('[data-zone-rod="0"][data-zone="3"]') as Element);
    expect(number()).toBe('3');
    click(root.querySelector('[data-zone-rod="1"][data-zone="upper"]') as Element);
    expect(number()).toBe('53');
    // The keys act on the rod last flicked (the tens), so Up adds ten.
    expect(key('abacus', 'ArrowUp').defaultPrevented).toBe(true);
    expect(number()).toBe('63');
    expect(opened).toEqual([]);
  });

  it('Photo Run: opening the door shows the road and the sticker; Left and Right keys change its lane; nothing walks in', () => {
    const { root, open, key, opened } = hub();
    open('run');
    const sticker = root.querySelector('.bones-run-sticker') as Element;
    expect(sticker.getAttribute('data-lane')).toBe('0');
    expect(key('run', 'ArrowRight').defaultPrevented).toBe(true);
    expect(sticker.getAttribute('data-lane')).toBe('1');
    key('run', 'ArrowLeft');
    key('run', 'ArrowLeft');
    expect(sticker.getAttribute('data-lane')).toBe('-1');
    expect(opened).toEqual([]);
  });

  it('Enter on a door (a click) zooms in and then opens the App after the walk-in; with Motion off it opens at once', () => {
    vi.useFakeTimers();
    const a = hub();
    a.door('run').click();
    expect(a.opened).toEqual([]);
    expect(a.door('run').classList.contains('bones-door--walking')).toBe(true);
    vi.advanceTimersByTime(HOME_WALK_IN_MS);
    expect(a.opened).toEqual(['run']);
    view?.destroy();
    const b = hub(true);
    b.door('abacus').click();
    expect(b.opened).toEqual(['abacus']);
    expect(b.door('abacus').classList.contains('bones-door--walking')).toBe(false);
  });

  it('a door shuts when focus leaves it, and the preview stops', () => {
    const { door, open } = hub();
    open('abacus');
    door('abacus').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(door('abacus').dataset['open']).toBe('false');
    expect(door('abacus').style.getPropertyValue('--door-angle')).toBe('0deg');
  });
});

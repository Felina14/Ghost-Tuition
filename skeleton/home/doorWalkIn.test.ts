// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_WALK_IN_MS, HOME_WALK_IN_SCALE } from '../constants';
import { createWalkIn, WALKING_DOOR_CLASS, WALKING_HUB_CLASS } from './doorWalkIn';

function page() {
  document.body.innerHTML = '<div class="bones-hub"><ul><li><a class="bones-door"><span class="bones-door-inside"></span></a></li></ul></div>';
  return { hub: document.querySelector('.bones-hub') as HTMLElement, door: document.querySelector('a') as HTMLElement, item: document.querySelector('li') as HTMLElement };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('walking in (P22; Req 5.8, 9.2)', () => {
  it('with motion: sets the zoom class, then calls navigate after HOME_WALK_IN_MS, at most 600 ms', () => {
    vi.useFakeTimers();
    const { hub, door, item } = page();
    const walk = createWalkIn({ gate: { allowed: () => true }, win: window });
    const nav = vi.fn();
    expect(walk.walkIn(door, nav)).toBe(true);
    expect(door.classList.contains(WALKING_DOOR_CLASS)).toBe(true);
    expect(hub.classList.contains(WALKING_HUB_CLASS)).toBe(true);
    expect(item.classList.contains('bones-hub-door-item--walking')).toBe(true);
    expect(walk.walking()).toBe(true);
    expect(HOME_WALK_IN_MS).toBeLessThanOrEqual(600);
    expect(HOME_WALK_IN_SCALE).toBe(2.2);
    vi.advanceTimersByTime(HOME_WALK_IN_MS - 1);
    expect(nav).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(nav).toHaveBeenCalledTimes(1);
  });

  it('without motion: calls navigate at once, with no zoom class', () => {
    vi.useFakeTimers();
    const { hub, door } = page();
    const walk = createWalkIn({ gate: { allowed: () => false }, win: window });
    const nav = vi.fn();
    expect(walk.walkIn(door, nav)).toBe(true);
    expect(nav).toHaveBeenCalledTimes(1);
    expect(door.classList.contains(WALKING_DOOR_CLASS)).toBe(false);
    expect(hub.classList.contains(WALKING_HUB_CLASS)).toBe(false);
    expect(walk.walking()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a second activation during the walk does nothing, so the app opens once', () => {
    vi.useFakeTimers();
    const { door } = page();
    const walk = createWalkIn({ gate: { allowed: () => true }, win: window });
    const nav = vi.fn();
    expect(walk.walkIn(door, nav)).toBe(true);
    expect(walk.walkIn(door, nav)).toBe(false);
    expect(walk.walkIn(door, nav)).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(nav).toHaveBeenCalledTimes(1);
  });

  it('the zoom is taken off again when the page is shown again (the back button), and a new walk can start', () => {
    vi.useFakeTimers();
    const { hub, door } = page();
    const walk = createWalkIn({ gate: { allowed: () => true }, win: window });
    const nav = vi.fn();
    walk.walkIn(door, nav);
    vi.advanceTimersByTime(HOME_WALK_IN_MS);
    window.dispatchEvent(new Event('pageshow'));
    expect(door.classList.contains(WALKING_DOOR_CLASS)).toBe(false);
    expect(hub.classList.contains(WALKING_HUB_CLASS)).toBe(false);
    expect(walk.walking()).toBe(false);
    expect(walk.walkIn(door, nav)).toBe(true);
    walk.destroy();
    expect(walk.walking()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

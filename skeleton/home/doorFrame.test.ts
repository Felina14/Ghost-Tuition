// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_DOOR_AREA_MIN_FRACTION, HOME_DOOR_OPEN_DEG, HOME_DOOR_OPEN_TOLERANCE_DEG } from '../constants';
import { hubLayout } from '../stage/hubLayout';
import type { DoorPreviewFactory, DoorPreviewHost } from '../types/doorPreview';
import { createDoor, doorGroupRect, type Door } from './doorFrame';

const css = readFileSync(join(import.meta.dirname, '../ui/home.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Brief: "about 30 degrees". Written here, with the requirement's 5 degree tolerance. */
const OPEN = 30;
const TOLERANCE = 5;

function ptr(type: string, pointerType = 'mouse'): Event {
  const e = new Event(type, { bubbles: type !== 'pointerenter' && type !== 'pointerleave' });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  return e;
}
function angle(d: Door): number {
  return Number.parseFloat(d.link.style.getPropertyValue('--door-angle'));
}

interface Spy {
  hosts: DoorPreviewHost[];
  starts: number;
  stops: number;
  disposes: number;
  keys: string[];
  interval: ReturnType<typeof setInterval> | null;
}
/** A preview that records its life and, while started, owns one timer, like a running animation. */
function spyFactory(opts: { handles?: string[] } = {}): { factory: DoorPreviewFactory; spy: Spy } {
  const spy: Spy = { hosts: [], starts: 0, stops: 0, disposes: 0, keys: [], interval: null };
  const factory: DoorPreviewFactory = (host) => {
    spy.hosts.push(host);
    host.element.addEventListener('keydown', (e) => {
      spy.keys.push((e as KeyboardEvent).key);
      if (opts.handles?.includes((e as KeyboardEvent).key)) e.preventDefault();
    });
    const marker = document.createElement('span');
    marker.className = 'spy-preview';
    host.element.append(marker);
    return {
      start() {
        spy.starts += 1;
        spy.interval = setInterval(() => undefined, 100);
      },
      stop() {
        spy.stops += 1;
        if (spy.interval !== null) clearInterval(spy.interval);
        spy.interval = null;
      },
      dispose() {
        spy.disposes += 1;
        marker.remove();
      },
    };
  };
  return { factory, spy };
}

function make(preview?: DoorPreviewFactory, allowed = true) {
  const entered: string[] = [];
  const walks: number[] = [];
  const gate = { allowed: () => allowed, subscribe: () => () => undefined };
  const walk = {
    walkIn: (_d: HTMLElement, nav: () => void): boolean => {
      walks.push(1);
      nav();
      return true;
    },
  };
  const art = document.createElement('span');
  art.className = 'art';
  const door = createDoor({ doc: document, gate, walk }, { id: 'x', title: 'Some App', href: '#/some', art, preview, onEnter: () => void entered.push('enter') });
  document.body.append(door.item);
  return { door, entered, walks, art };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the door (P17; Req 5.2, 5.3)', () => {
  it('is one link to the route, named by the title, with planks, iron hinges, an arched leaf, a knob and a lantern above', () => {
    const { door } = make();
    expect(door.link.tagName).toBe('A');
    expect(door.link.getAttribute('href')).toBe('#/some');
    expect(door.link.textContent).toBe('Some App');
    expect(door.link.dataset['app']).toBe('x');
    expect(door.link.querySelectorAll('button, a, input')).toHaveLength(0);
    expect(door.link.querySelectorAll('.bones-door-plank').length).toBeGreaterThanOrEqual(4);
    expect(door.link.querySelectorAll('.bones-door-hinge')).toHaveLength(2);
    expect(door.link.querySelector('.bones-door-leaf')?.getAttribute('aria-hidden')).toBe('true');
    expect(door.link.querySelector('.bones-door-knob')).not.toBeNull();
    const lantern = door.item.querySelector('.bones-door-lantern') as HTMLElement;
    expect(lantern.getAttribute('aria-hidden')).toBe('true');
    expect(lantern.querySelector('svg')).not.toBeNull();
    // The lantern is above the frame in the document and not part of the link, so it adds nothing to the link's name.
    expect(door.link.contains(lantern)).toBe(false);
    // The arched top is on the leaf and the doorway.
    expect(css).toMatch(/\.bones-door-leaf\s*\{[^}]*border-radius:\s*var\(--bones-radius-arch\)/);
  });

  it('opens to 30 degrees (within 5) on hover and on focus, and shuts when both are gone', () => {
    expect(HOME_DOOR_OPEN_DEG).toBe(OPEN);
    expect(HOME_DOOR_OPEN_TOLERANCE_DEG).toBe(TOLERANCE);
    const { door } = make();
    expect(angle(door)).toBe(0);
    expect(door.isOpen()).toBe(false);
    door.item.dispatchEvent(ptr('pointerenter'));
    expect(door.isOpen()).toBe(true);
    expect(door.link.dataset['open']).toBe('true');
    expect(Math.abs(angle(door) - OPEN)).toBeLessThanOrEqual(TOLERANCE);
    door.item.dispatchEvent(ptr('pointerleave'));
    expect(angle(door)).toBe(0);
    // Focus does the same, and keeps it open while the pointer is away.
    door.link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(Math.abs(angle(door) - OPEN)).toBeLessThanOrEqual(TOLERANCE);
    door.item.dispatchEvent(ptr('pointerenter'));
    door.item.dispatchEvent(ptr('pointerleave'));
    expect(door.isOpen()).toBe(true);
    door.link.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(door.isOpen()).toBe(false);
  });

  it('the leaf turns by --door-angle about its hinge edge, warm light shows when open, and the leaf is not moved when shut', () => {
    expect(css).toMatch(/\.bones-door-leaf\s*\{[^}]*transform-origin:\s*0 50%/);
    expect(css).toMatch(/\.bones-door-leaf\s*\{[^}]*transform:\s*perspective\([^)]*\)\s*rotateY\(var\(--door-angle,\s*0deg\)\)/);
    expect(css).toMatch(/\.bones-door\[data-open='true'\] \.bones-door-light\s*\{[^}]*opacity:\s*1/);
    expect(css).toMatch(/\.bones-door-light\s*\{[^}]*--bones-accent-warm/);
    for (const m of css.matchAll(/\.bones-door[^{]*\{[^}]*box-shadow:[^;]*?(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(12);
    expect(css).toMatch(/\.bones-door\[data-open='true'\] \.bones-door-pic\s*\{[^}]*visibility:\s*visible/);
    expect(css).toMatch(/\.bones-door-pic\s*\{[^}]*visibility:\s*hidden/);
  });

  it('the Hub mounts the door group sized as the design says: at least 55% of the height at 1280x720, side by side, and both visible on a phone', () => {
    const l = hubLayout(1280, 720, 2);
    const groups = l.doors.map((d) => doorGroupRect(d, l.wide));
    for (const g of groups) {
      expect(g.h / 720).toBeGreaterThanOrEqual(HOME_DOOR_AREA_MIN_FRACTION);
      expect(g.y).toBeGreaterThanOrEqual(l.line.y + l.line.h); // the lantern hangs below the title block
      expect(g.y + g.h).toBeLessThanOrEqual(720);
    }
    expect(groups[0]!.x + groups[0]!.w).toBeLessThanOrEqual(groups[1]!.x); // side by side
    expect(groups[0]!.y).toBe(groups[1]!.y);
    expect(HOME_DOOR_AREA_MIN_FRACTION).toBe(0.55);
    // A phone: the doors stack, each fully on screen and at least 44 px in both directions; the lantern hangs inside the frame.
    const p = hubLayout(360, 640, 2);
    for (const d of p.doors) {
      expect(doorGroupRect(d, p.wide)).toEqual(d);
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w).toBeLessThanOrEqual(360);
      expect(d.y + d.h).toBeLessThanOrEqual(640);
      expect(Math.min(d.w, d.h)).toBeGreaterThanOrEqual(44);
    }
    expect(p.doors[0]!.y + p.doors[0]!.h).toBeLessThanOrEqual(p.doors[1]!.y);
  });
});

describe('the door preview lifecycle (P18; Req 5.4, 5.7, 5.10)', () => {
  it('makes the preview only when the door first opens, starts it on each open and stops it on each close, and holds no timer while shut', () => {
    vi.useFakeTimers();
    const { factory, spy } = spyFactory();
    const { door } = make(factory);
    expect(spy.hosts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    for (let i = 1; i <= 3; i += 1) {
      door.item.dispatchEvent(ptr('pointerenter'));
      expect(spy.starts).toBe(i);
      expect(vi.getTimerCount()).toBe(1);
      door.item.dispatchEvent(ptr('pointerleave'));
      expect(spy.stops).toBe(i);
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(spy.hosts).toHaveLength(1);
    door.destroy();
    expect(spy.disposes).toBe(1);
  });

  it('gives the factory only the doorway and a motion flag, and keeps the picture off the screen once a preview is made', () => {
    const { factory, spy } = spyFactory();
    const { door, art } = make(factory);
    door.setOpen(true);
    const host = spy.hosts[0] as DoorPreviewHost;
    expect(Object.keys(host).sort()).toEqual(['element', 'motionAllowed']);
    expect(host.element).toBe(door.opening);
    expect(host.motionAllowed()).toBe(true);
    expect(door.opening.contains(art)).toBe(false);
    expect(door.opening.getAttribute('aria-hidden')).toBe('true');
  });

  it('the motion flag follows the gate', () => {
    const { factory, spy } = spyFactory();
    const { door } = make(factory, false);
    door.setOpen(true);
    expect((spy.hosts[0] as DoorPreviewHost).motionAllowed()).toBe(false);
  });

  it('an App with no preview keeps the picture in the doorway; a preview that throws falls back to it and the door still works', () => {
    const none = make(undefined);
    none.door.setOpen(true);
    expect(none.door.opening.contains(none.art)).toBe(true);
    document.body.innerHTML = '';
    const onMake = make(() => {
      throw new Error('nope');
    });
    onMake.door.setOpen(true);
    expect(onMake.door.opening.contains(onMake.art)).toBe(true);
    onMake.door.link.click();
    expect(onMake.entered).toEqual(['enter']);
    document.body.innerHTML = '';
    const onStart = make(() => ({
      start() {
        throw new Error('no start');
      },
      stop: () => undefined,
      dispose: () => undefined,
    }));
    onStart.door.setOpen(true);
    expect(onStart.door.opening.contains(onStart.art)).toBe(true);
    onStart.door.setOpen(false);
  });
});

describe('keys, taps and walking in (P21; Req 5.8, 5.9, 10.6)', () => {
  it('a key typed on the open door goes to the preview, and a key the preview handles is kept from the page', () => {
    const { factory, spy } = spyFactory({ handles: ['ArrowLeft'] });
    const { door, entered } = make(factory);
    door.link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const left = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    const right = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    door.link.dispatchEvent(left);
    door.link.dispatchEvent(right);
    expect(spy.keys).toEqual(['ArrowLeft', 'ArrowRight']);
    expect(left.defaultPrevented).toBe(true);
    expect(right.defaultPrevented).toBe(false);
    expect(entered).toEqual([]);
  });

  it('Enter, Tab and Escape are never given to the preview; a shut door gives it nothing', () => {
    const { factory, spy } = spyFactory();
    const { door } = make(factory);
    door.link.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(spy.hosts).toHaveLength(0);
    door.link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    for (const key of ['Enter', 'Tab', 'Escape']) door.link.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(spy.keys).toEqual([]);
  });

  it('keys and taps inside the doorway never walk in; Enter on the link (a click) and a click on the frame do', () => {
    const { factory } = spyFactory();
    const { door, entered } = make(factory);
    door.link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const inside = door.opening.querySelector('.spy-preview') as HTMLElement;
    const tap = new MouseEvent('click', { bubbles: true, cancelable: true });
    inside.dispatchEvent(tap);
    door.opening.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(entered).toEqual([]);
    expect(tap.defaultPrevented).toBe(true); // the link's own navigation is stopped too
    door.link.querySelector('.bones-door-title')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(entered).toEqual(['enter']);
    door.link.click();
    expect(entered).toEqual(['enter', 'enter']);
  });

  it('Escape returns focus to the door link', () => {
    const { door } = make();
    door.link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).not.toBe(door.link);
    door.link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(door.link);
  });

  it('a finger has no hover: its first tap opens the door, its second walks in, and a tap away shuts it', () => {
    const { door, entered } = make();
    door.item.dispatchEvent(ptr('pointerenter', 'touch'));
    expect(door.isOpen()).toBe(false);
    door.link.dispatchEvent(ptr('pointerdown', 'touch'));
    door.link.click();
    expect(door.isOpen()).toBe(true);
    expect(entered).toEqual([]);
    door.link.dispatchEvent(ptr('pointerdown', 'touch'));
    door.link.click();
    expect(entered).toEqual(['enter']);
    const away = ptr('pointerdown', 'touch');
    document.body.dispatchEvent(away);
    expect(door.isOpen()).toBe(false);
  });
});

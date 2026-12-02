// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNKNOWN_ROUTE_MESSAGE } from '../constants';
import type { GateState } from '../gate/gate';
import type { Tracker } from '../tracker/tracker';
import { discoverRegistry } from './discovery';
import { knownRouteIds } from './registry';
import { createShell, type LessonMount, type LessonMountContext, type ShellHost } from './shell';

/** A window with a history: setting the hash adds an entry and fires `hashchange`; `back()` goes to the previous entry. */
function fakeHost(initial: string): ShellHost & { back(): void; entries(): string[]; listeners(): number } {
  const stack = [initial];
  let at = 0;
  const ls = new Set<() => void>();
  const fire = (): void => [...ls].forEach((l) => l());
  return {
    location: {
      get hash(): string {
        return stack[at] ?? '';
      },
      set hash(v: string) {
        if (v === (stack[at] ?? '')) return;
        stack.splice(at + 1);
        stack.push(v);
        at++;
        fire();
      },
    },
    addEventListener: (_t, l) => void ls.add(l),
    removeEventListener: (_t, l) => void ls.delete(l),
    back() {
      if (at > 0) {
        at--;
        fire();
      }
    },
    entries: () => [...stack],
    listeners: () => ls.size,
  };
}

function setup(initial: string, opts: { withAuthor?: boolean } = {}) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const host = fakeHost(initial);
  const log = { mounts: [] as LessonMountContext[], unmounted: 0, trackers: 0, launched: 0, confirmed: 0, authors: 0, authorsGone: 0 };
  const tracker: Tracker = { launch: () => void log.launched++, confirmCamera: async () => void log.confirmed++, leave: () => undefined, state: () => ({ phase: 'Calibrating', required: [], nonCameraPath: false, lowSince: null, holdSince: null }) as GateState };
  const registry = discoverRegistry();
  const shell = createShell({
    doc: document,
    root,
    registry,
    host,
    createTracker: () => (log.trackers++, tracker),
    mountLesson: (ctx): LessonMount => {
      log.mounts.push(ctx);
      return { sink: { onDeliver: () => undefined, onGateEffect: () => undefined, onRawFrame: () => undefined }, start: () => undefined, unmount: () => void log.unmounted++ };
    },
    ...(opts.withAuthor ? { mountAuthor: () => (log.authors++, { unmount: () => void log.authorsGone++ }) } : {}),
  });
  return { root, host, log, shell, registry };
}
const screens = (root: HTMLElement): number => root.querySelectorAll('.bones-stage, .bones-lean, .bones-hub').length;
const door = (root: HTMLElement, id: string): HTMLButtonElement => root.querySelector(`[data-app="${id}"]`) as HTMLButtonElement;

let shells: Array<{ destroy(): void }> = [];
const make = (initial: string, opts: { withAuthor?: boolean } = {}): ReturnType<typeof setup> => {
  const s = setup(initial, opts);
  shells.push(s.shell);
  return s;
};
afterEach(() => {
  for (const s of shells) s.destroy();
  shells = [];
});

describe('routes (P1)', () => {
  it('builds exactly one screen for #/, #/abacus, #/run and #/author, tearing the old one down first', () => {
    const { root, host, log } = make('', { withAuthor: true });
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    expect(screens(root)).toBe(1);
    host.location.hash = '#/abacus';
    expect(log.mounts.map((m) => m.app.id)).toEqual(['abacus']);
    expect(screens(root)).toBe(1);
    expect(root.querySelector('[data-view="home"]')).toBeNull();
    host.location.hash = '#/run';
    expect(log.mounts.map((m) => m.app.id)).toEqual(['abacus', 'run']);
    expect(log.unmounted).toBe(1); // the first lesson was taken down before the second was built
    expect(screens(root)).toBe(1);
    host.location.hash = '#/author';
    expect(log.authors).toBe(1);
    expect(log.unmounted).toBe(2);
    expect(screens(root)).toBe(1);
    host.location.hash = '#/';
    expect(log.authorsGone).toBe(1);
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    expect(screens(root)).toBe(1);
  });

  it('a door sets the hash, and the browser Back button returns to the Hub', () => {
    const { root, host, log } = make('#/');
    door(root, 'abacus').click();
    expect(host.location.hash).toBe('#/abacus');
    expect(log.mounts).toHaveLength(1);
    host.back();
    expect(host.location.hash).toBe('#/');
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    expect(log.unmounted).toBe(1);
    door(root, 'run').click();
    expect(host.location.hash).toBe('#/run');
    expect(log.mounts.map((m) => m.app.id)).toEqual(['abacus', 'run']);
  });

  it('the Back-to-home control and showHome go to #/, and a leaving lesson also uses it', () => {
    const { root, host, shell, log } = make('#/run');
    expect(log.mounts).toHaveLength(1);
    (root.querySelector('[data-control="back"]') as HTMLButtonElement).click();
    expect(host.location.hash).toBe('#/');
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    host.location.hash = '#/abacus';
    shell.showHome();
    expect(host.location.hash).toBe('#/');
    expect(host.entries()).toEqual(['#/run', '#/', '#/abacus', '#/']);
  });

  it('an unknown or reserved-looking hash shows the Hub with the locked-door line', () => {
    for (const h of ['#/nope', '#/abacus/extra', '#/sign-not-there', 'abacus']) {
      const { root } = make(h);
      expect(root.querySelector('[data-view="home"]'), h).not.toBeNull();
      expect(root.querySelector('.bones-hub-status')?.textContent, h).toBe(UNKNOWN_ROUTE_MESSAGE);
      expect(screens(root)).toBe(1);
    }
    const { root } = make('');
    expect(root.querySelector('.bones-hub-status')).toBeNull();
  });

  it('Author Mode without a screen in this build stays on the Hub with a note', () => {
    const { root, host } = make('#/author');
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    expect(root.querySelector('.bones-hub-status')?.textContent).toContain('Author Mode is not available');
    expect(host.location.hash).toBe('#/author');
  });

  it('sets a title that starts with Ghost Tuition on every page, with the App title on an App page', () => {
    const { host, registry } = make('');
    const titleOf = (id: string): string => registry.apps.find((a) => a.id === id)?.title ?? '';
    for (const h of ['#/', '#/abacus', '#/run', '#/nope', '#/author', '#/']) {
      host.location.hash = h;
      expect(document.title.startsWith('Ghost Tuition'), h).toBe(true);
    }
    host.location.hash = '#/run';
    expect(document.title).toBe(`Ghost Tuition: ${titleOf('run')}`);
    expect(document.title).toBe('Ghost Tuition: Photo Run');
  });

  it('gives Photo Run the route id "run"', () => {
    const { registry } = make('');
    expect(registry.apps.find((a) => a.id === 'run')?.routeId).toBe('run');
    expect(knownRouteIds(registry).has('run')).toBe(true);
    expect(knownRouteIds(registry).has('abacus')).toBe(true);
  });

  it('last hash wins: for any sequence of hashes the screen is the page of the last one, and only one is alive', () => {
    const hashes = ['#/', '#/abacus', '#/run', '#/author', '#/nope', '', '#/RUN/'];
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...hashes), { minLength: 1, maxLength: 12 }), (seq) => {
        const { root, host, log } = setup('', { withAuthor: true });
        for (const h of seq) host.location.hash = h;
        const last = seq.at(-1) as string;
        const body = last.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
        expect(screens(root)).toBe(1);
        const isApp = ['abacus', 'run'].includes(body); // camera-free Apps mount at once
        if (isApp || body === 'author') expect(root.querySelector('[data-view="home"]')).toBeNull();
        else expect(root.querySelector('[data-view="home"]')).not.toBeNull();
        // Everything that was built and is no longer shown was torn down.
        expect(log.mounts.length + log.authors).toBeGreaterThanOrEqual(log.unmounted + log.authorsGone);
        expect(log.mounts.length - log.unmounted + (log.authors - log.authorsGone)).toBe(isApp || body === 'author' ? 1 : 0);
        host.location.hash = '#/';
        expect(host.listeners()).toBeGreaterThan(0);
      }),
    );
  });
});

describe('a direct load never opens the camera (Req 4.1)', () => {
  const gum = vi.fn();
  afterEach(() => gum.mockReset());
  it('asks for nothing on #/abacus and #/run, and not before the camera explanation on a camera App', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: gum } });
    for (const h of ['#/abacus', '#/run']) {
      const { log } = make(h);
      expect(log.trackers, h).toBe(0);
      expect(log.mounts[0]?.camera, h).toBe(false);
    }
    const sign = make('#/sign'); // a hidden App that does use the camera: its tracker waits at the explanation
    expect(sign.log.trackers).toBe(1);
    expect(sign.log.launched).toBe(1);
    expect(sign.log.confirmed).toBe(0);
    expect(gum).not.toHaveBeenCalled();
  });
});

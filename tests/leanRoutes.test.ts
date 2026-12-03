// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNKNOWN_ROUTE_MESSAGE } from '../skeleton/constants';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { knownRouteIds } from '../skeleton/shell/registry';
import { createShell, type LessonMount, type LessonMountContext, type ShellHost } from '../skeleton/shell/shell';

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

function setup(initial: string) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const host = fakeHost(initial);
  const log = { mounts: [] as LessonMountContext[], unmounted: 0 };
  const registry = discoverRegistry();
  const shell = createShell({
    doc: document,
    root,
    registry,
    host,
    mountLesson: (ctx): LessonMount => {
      log.mounts.push(ctx);
      return { start: () => undefined, unmount: () => void log.unmounted++ };
    },
  });
  return { root, host, log, shell, registry };
}
const screens = (root: HTMLElement): number => root.querySelectorAll('.bones-stage, .bones-lean, .bones-hub').length;
const door = (root: HTMLElement, id: string): HTMLButtonElement => root.querySelector(`[data-app="${id}"]`) as HTMLButtonElement;

let shells: Array<{ destroy(): void }> = [];
const make = (initial: string): ReturnType<typeof setup> => {
  const s = setup(initial);
  shells.push(s.shell);
  return s;
};
afterEach(() => {
  for (const s of shells) s.destroy();
  shells = [];
});

describe('routes (P1)', () => {
  it('builds exactly one screen for #/, #/abacus and #/run, tearing the old one down first; #/author is the Hub', () => {
    const { root, host, log } = make('');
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
    expect(log.unmounted).toBe(2);
    expect(screens(root)).toBe(1);
    expect(root.querySelector('[data-view="home"]')).not.toBeNull(); // Author Mode was removed (lean-skeleton): an unknown route
    host.location.hash = '#/';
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

  // skeleton-extensions P53, kept after lean-skeleton task 3.2: there is no camera, so every lesson's gate is Active (never Calibrating) and the Shell
  // has no tracker to start. Only the learner's own Pause, inside the lesson screen, pauses a lesson.
  it('P53 cameraless gate: for any sequence of App routes, every mounted lesson sees an Active gate, and the Shell takes no tracker', () => {
    const ids = [...knownRouteIds(discoverRegistry())];
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...ids, 'nope', ''), { minLength: 1, maxLength: 6 }), (route) => {
        const s = setup('#/');
        for (const r of route) s.host.location.hash = `#/${r}`;
        for (const ctx of s.log.mounts) {
          expect(ctx.gateState().phase).toBe('Active');
          expect(Object.keys(ctx)).not.toEqual(expect.arrayContaining(['camera']));
        }
        s.shell.destroy();
      }),
    );
  });

  it('P67 (lean-skeleton Req 1.4, 1.6): #/author and any hash that is not a route show the Hub with the locked-door line', () => {
    const { root, host } = make('#/author');
    expect(root.querySelector('[data-view="home"]')).not.toBeNull();
    expect(root.querySelector('.bones-hub-status')?.textContent).toBe(UNKNOWN_ROUTE_MESSAGE);
    expect(host.location.hash).toBe('#/author');
    const known = new Set(['', 'abacus', 'run']);
    fc.assert(
      fc.property(fc.string({ maxLength: 16 }), (word) => {
        fc.pre(!known.has(word.replace(/\/+$/, '').toLowerCase()) && !word.includes('/'));
        const s = setup(`#/${word}`);
        expect(s.root.querySelector('[data-view="home"]')).not.toBeNull();
        expect(s.log.mounts).toHaveLength(0);
        s.shell.destroy();
      }),
    );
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
        const { root, host, log } = setup('');
        for (const h of seq) host.location.hash = h;
        const last = seq.at(-1) as string;
        const body = last.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
        expect(screens(root)).toBe(1);
        const isApp = ['abacus', 'run'].includes(body); // camera-free Apps mount at once
        if (isApp) expect(root.querySelector('[data-view="home"]')).toBeNull();
        else expect(root.querySelector('[data-view="home"]')).not.toBeNull();
        // Everything that was built and is no longer shown was torn down.
        expect(log.mounts.length).toBeGreaterThanOrEqual(log.unmounted);
        expect(log.mounts.length - log.unmounted).toBe(isApp ? 1 : 0);
        host.location.hash = '#/';
        expect(host.listeners()).toBeGreaterThan(0);
      }),
    );
  });
});

describe('a direct load never opens the camera (Req 4.1)', () => {
  const gum = vi.fn();
  afterEach(() => gum.mockReset());
  it('asks for nothing on #/abacus and #/run', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: gum } });
    for (const h of ['#/abacus', '#/run']) {
      const { log } = make(h);
      expect(log.mounts, h).toHaveLength(1);
    }
    expect(gum).not.toHaveBeenCalled();
  });
});

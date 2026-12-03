import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { routeOf, startRouter, type RouterHost } from './route';

describe('routeOf (visual-design 6.1)', () => {
  it.each([
    ['/', '', 'home'],
    ['/styleguide', '', 'styleguide'],
    ['/styleguide/', '', 'styleguide'],
    ['/bones/styleguide', '', 'styleguide'],
    ['/', '#/styleguide', 'styleguide'],
    ['/', '#styleguide', 'styleguide'],
    ['/', '#/styleguide/', 'styleguide'],
    ['/styleguide', '#/', 'home'],
    ['/', '#/home', 'home'],
    ['/styleguides', '', 'home'],
    ['/my-styleguide', '', 'home'],
    ['/', '#section', 'home'],
    ['/', '?x=#/styleguide', 'home'],
  ] as const)('%s %s -> %s', (pathname, hash, route) => {
    expect(routeOf({ pathname, hash })).toBe(route);
  });

  it('a hash route always decides over the path', () => {
    fc.assert(
      fc.property(fc.constantFrom('/', '/styleguide', '/x/styleguide/'), fc.string({ maxLength: 12 }).filter((s) => !/^\/?styleguide\/?$/i.test(s)), (pathname, rest) => {
        expect(routeOf({ pathname, hash: `#/${rest}` })).toBe('home');
        expect(routeOf({ pathname, hash: '#/styleguide' })).toBe('styleguide');
      }),
    );
  });
});

function fakeHost(pathname: string, hash: string) {
  const listeners = new Set<() => void>();
  const location = { pathname, hash };
  const host: RouterHost = { location, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
  return { host, listeners, go: (h: string) => ((location.hash = h), listeners.forEach((l) => l())) };
}

describe('startRouter', () => {
  it('on the styleguide route only the styleguide view is built: the app (Shell, tracker, voice) is never created', () => {
    const app = vi.fn(() => () => undefined);
    const styleguide = vi.fn(() => () => undefined);
    const f = fakeHost('/styleguide', '');
    const r = startRouter(f.host, { home: app, styleguide });
    expect(r.current()).toBe('styleguide');
    expect(styleguide).toHaveBeenCalledOnce();
    expect(app).not.toHaveBeenCalled();
  });

  it('switches on hashchange, taking the old page down first, and ignores a change to the same page', () => {
    const log: string[] = [];
    const view = (n: string) => () => (log.push(`up ${n}`), () => void log.push(`down ${n}`));
    const f = fakeHost('/', '');
    const r = startRouter(f.host, { home: view('home'), styleguide: view('styleguide') });
    f.go('#/styleguide');
    f.go('#styleguide');
    f.go('#/');
    expect(log).toEqual(['up home', 'down home', 'up styleguide', 'down styleguide', 'up home']);
    r.stop();
    expect(f.listeners.size).toBe(0);
    expect(log.at(-1)).toBe('down home');
  });

  it('src/main.ts builds the Shell only inside the home view', () => {
    const main = readFileSync(join(import.meta.dirname, '../../src/main.ts'), 'utf8');
    const router = main.indexOf('startRouter(window');
    expect(router).toBeGreaterThan(0);
    const showApp = main.slice(main.indexOf('function showApp'), main.indexOf('if (root) {'));
    expect(showApp).toContain('createShell(');
    expect(main).not.toMatch(/createTracker|tracker\//); // lean-skeleton 3.4: there is no tracker
    expect(main.slice(router)).not.toMatch(/createShell|createVoiceClient|WebSocket/);
    expect(main.slice(0, main.indexOf('function showApp')).replace(/^import .*$/gm, '')).not.toMatch(/createShell\(/);
  });
});

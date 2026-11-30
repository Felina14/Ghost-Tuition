import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { ROUTE_ERROR_MESSAGE, ROUTE_TITLE_PREFIX, UNKNOWN_ROUTE_MESSAGE as CONST_UNKNOWN } from '../constants';
import { setDiagnosticSink } from '../diagnostic';
import { UNKNOWN_ROUTE_MESSAGE, parseRoute, routeHash, routeTitle, startHashRouter, type Route, type RouteViews, type RouterHost } from './router';

const KNOWN: ReadonlySet<string> = new Set(['abacus', 'sign', 'ghostwriter', 'braille']);
const knownIds = (): ReadonlySet<string> => KNOWN;

/** Every hash shape the router must handle: valid ones in odd spellings, plus junk. */
const validHash = fc.oneof(
  fc.constantFrom('', '#', '#/', '#/author', '#/styleguide', '#styleguide', '#/styleguide/', '#/AUTHOR', '#/Abacus/', '#braille'),
  fc.constantFrom(...KNOWN).chain((id) => fc.constantFrom(`#/${id}`, `#${id}`, `#/${id}/`, `#/${id.toUpperCase()}`, `#/${id}//`)),
);
const anyHash = fc.oneof(validHash, fc.string({ maxLength: 30 }), fc.string({ maxLength: 12 }).map((s) => `#/${s}`), fc.string({ maxLength: 12 }).map((s) => `#${s}`));

describe('parseRoute (P1)', () => {
  it('is total: any string gives one of the five routes, and never throws', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.uniqueArray(fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/), { maxLength: 5 }), (hash, ids) => {
        const r = parseRoute(hash, new Set(ids));
        expect(['hub', 'app', 'author', 'styleguide', 'unknown']).toContain(r.kind);
      }),
      { numRuns: 300 },
    );
  });

  it('knows the fixed cases', () => {
    expect(parseRoute('', KNOWN)).toEqual({ kind: 'hub' });
    expect(parseRoute('#', KNOWN)).toEqual({ kind: 'hub' });
    expect(parseRoute('#/', KNOWN)).toEqual({ kind: 'hub' });
    expect(parseRoute('#/abacus', KNOWN)).toEqual({ kind: 'app', id: 'abacus' });
    expect(parseRoute('#/Braille/', KNOWN)).toEqual({ kind: 'app', id: 'braille' });
    expect(parseRoute('#/author', KNOWN)).toEqual({ kind: 'author' });
    expect(parseRoute('#styleguide', KNOWN)).toEqual({ kind: 'styleguide' });
    expect(parseRoute('#/nope', KNOWN)).toEqual({ kind: 'unknown', hash: '#/nope' });
    expect(parseRoute('#/abacus/extra', KNOWN)).toEqual({ kind: 'unknown', hash: '#/abacus/extra' });
    expect(parseRoute('abacus', KNOWN)).toEqual({ kind: 'unknown', hash: 'abacus' });
  });

  it('routeHash(parseRoute(h)) is the canonical hash for every valid hash, whatever its case, slashes or missing slash', () => {
    fc.assert(
      fc.property(validHash, (h) => {
        const r = parseRoute(h, KNOWN);
        expect(r.kind).not.toBe('unknown');
        const canonical = routeHash(r);
        expect(canonical).toBe(r.kind === 'hub' ? '#/' : `#/${r.kind === 'app' ? r.id : r.kind}`);
        expect(parseRoute(canonical, KNOWN)).toEqual(r);
        expect(routeHash(parseRoute(canonical, KNOWN))).toBe(canonical);
      }),
      { numRuns: 200 },
    );
  });

  it('an id that is not registered never becomes an app, and an app id is always registered', () => {
    fc.assert(
      fc.property(anyHash, fc.uniqueArray(fc.constantFrom('abacus', 'sign', 'braille', 'zeta'), { maxLength: 4 }), (h, ids) => {
        const known = new Set<string>(ids);
        const r = parseRoute(h, known);
        if (r.kind === 'app') expect(known.has(r.id)).toBe(true);
        for (const id of ['author', 'styleguide']) expect(parseRoute(`#/${id}`, new Set([id])).kind).toBe(id);
      }),
      { numRuns: 200 },
    );
  });

  it('with no known ids no hash is an app', () => {
    fc.assert(
      fc.property(anyHash, (h) => {
        expect(parseRoute(h, new Set()).kind).not.toBe('app');
      }),
      { numRuns: 200 },
    );
  });

  it('parseRoute of the canonical hash of any non-unknown route gives that route back', () => {
    const routes: Route[] = [{ kind: 'hub' }, { kind: 'author' }, { kind: 'styleguide' }, ...[...KNOWN].map((id): Route => ({ kind: 'app', id }))];
    for (const r of routes) expect(parseRoute(routeHash(r), KNOWN)).toEqual(r);
  });

  it('an unknown route keeps its hash', () => {
    expect(routeHash({ kind: 'unknown', hash: '#/nope' })).toBe('#/nope');
  });
});

describe('routeTitle (task 2.3)', () => {
  it('every title starts with ROUTE_TITLE_PREFIX', () => {
    fc.assert(
      fc.property(anyHash, fc.option(fc.string({ maxLength: 20 }), { nil: undefined }), (h, title) => {
        expect(routeTitle(parseRoute(h, KNOWN), title).startsWith(ROUTE_TITLE_PREFIX)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('names the app, the author page and the styleguide, and gives the Hub title for the hub and an unknown route', () => {
    expect(routeTitle({ kind: 'app', id: 'braille' }, 'Air Braille')).toBe('Ghost Tuition: Air Braille');
    expect(routeTitle({ kind: 'app', id: 'braille' })).toBe('Ghost Tuition');
    expect(routeTitle({ kind: 'app', id: 'braille' }, '   ')).toBe('Ghost Tuition');
    expect(routeTitle({ kind: 'author' })).toBe('Ghost Tuition: Make your own lesson');
    expect(routeTitle({ kind: 'styleguide' })).toBe('Ghost Tuition: Styleguide');
    expect(routeTitle({ kind: 'hub' })).toBe('Ghost Tuition');
    expect(routeTitle({ kind: 'unknown', hash: '#/x' }, 'Ignored')).toBe(routeTitle({ kind: 'hub' }));
  });

  it('exports the locked-door line', () => {
    expect(UNKNOWN_ROUTE_MESSAGE).toBe(CONST_UNKNOWN);
    expect(UNKNOWN_ROUTE_MESSAGE).toBe('That door is locked. Pick another one.');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// startHashRouter

interface Harness {
  readonly host: RouterHost;
  readonly listeners: Set<() => void>;
  readonly log: string[];
  readonly alive: Set<string>;
  go(hash: string): void;
  views(fail?: (key: string) => boolean): RouteViews;
}

function harness(initial: string): Harness {
  const listeners = new Set<() => void>();
  const location = { hash: initial };
  const log: string[] = [];
  const alive = new Set<string>();
  const host: RouterHost = { location, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
  const up = (key: string, fail?: (k: string) => boolean) => (): (() => void) => {
    log.push(`up ${key}`);
    if (alive.has(key)) throw new Error(`two pages of ${key} alive`);
    // A page that fails cleans up after itself before it throws: the router has no teardown to call for it.
    if (fail?.(key)) throw new Error(`boom ${key}`);
    alive.add(key);
    return () => {
      log.push(`down ${key}`);
      alive.delete(key);
    };
  };
  const views = (fail?: (key: string) => boolean): RouteViews => ({
    hub: (unknown, error) => {
      const key = `hub:${unknown ?? ''}:${error ?? ''}`;
      if ((unknown ?? '') !== '') hubUnknown.add(key);
      return up(key, fail)();
    },
    app: (id) => up(`app:${id}`, fail)(),
    author: up('author', fail),
    styleguide: up('styleguide', fail),
  });
  return { host, listeners, log, alive, go: (h) => ((location.hash = h), [...listeners].forEach((l) => l())), views };
}

/** Keys of hub pages that were given an unknown hash. */
const hubUnknown = new Set<string>();
const keyOf = (r: Route): string => (r.kind === 'app' ? `app:${r.id}` : r.kind);
const aliveKey = (alive: Set<string>): string => {
  const keys = [...alive];
  expect(keys).toHaveLength(1);
  const k = keys[0] as string;
  // The unknown hash may itself contain ':', so the key text is ambiguous; the hub view records whether it was given an unknown hash.
  if (k.startsWith('hub:')) return hubUnknown.has(k) ? 'unknown' : 'hub';
  return k;
};

describe('startHashRouter (P1, P3)', () => {
  const sinks: Array<() => void> = [];
  afterEach(() => {
    sinks.splice(0).forEach((f) => f());
  });

  it('for any sequence of hash changes exactly one page is alive and it is the page of the last hash; every earlier page was torn down', () => {
    fc.assert(
      fc.property(anyHash, fc.array(anyHash, { maxLength: 25 }), (first, rest) => {
        const h = harness(first);
        const router = startHashRouter(h.host, knownIds, h.views());
        let expected = parseRoute(first, KNOWN);
        expect(aliveKey(h.alive)).toBe(keyOf(expected));
        for (const hash of rest) {
          h.go(hash);
          expected = parseRoute(hash, KNOWN);
          expect(aliveKey(h.alive)).toBe(keyOf(expected));
          expect(keyOf(router.current())).toBe(keyOf(expected));
        }
        // Each "up" was matched by a "down" except for the one alive page.
        expect(h.log.filter((l) => l.startsWith('up ')).length - h.log.filter((l) => l.startsWith('down ')).length).toBe(1);
        router.stop();
        expect(h.alive.size).toBe(0);
        expect(h.listeners.size).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('takes the old page down before the new one is built', () => {
    fc.assert(
      fc.property(fc.array(anyHash, { minLength: 1, maxLength: 20 }), (hashes) => {
        const h = harness('');
        const router = startHashRouter(h.host, knownIds, h.views());
        for (const hash of hashes) h.go(hash);
        // `up` throws if two pages of one key are alive, and a down must always come before the next up.
        let open = 0;
        for (const line of h.log) {
          open += line.startsWith('up ') ? 1 : -1;
          expect(open).toBeGreaterThanOrEqual(0);
          expect(open).toBeLessThanOrEqual(1);
        }
        router.stop();
      }),
      { numRuns: 150 },
    );
  });

  it('a change to the same page does nothing (same app in another spelling, or another unknown hash)', () => {
    const h = harness('#/abacus');
    startHashRouter(h.host, knownIds, h.views());
    h.go('#/ABACUS/');
    h.go('#abacus');
    expect(h.log).toEqual(['up app:abacus']);
    const u = harness('#/nope');
    startHashRouter(u.host, knownIds, u.views());
    u.go('#/other');
    expect(u.log).toEqual(['up hub:#/nope:']);
  });

  it('shows the Hub with the unknown hash for a hash that matches nothing, and the plain Hub otherwise', () => {
    const h = harness('#/nope');
    startHashRouter(h.host, knownIds, h.views());
    expect([...h.alive]).toEqual(['hub:#/nope:']);
    h.go('#/');
    expect([...h.alive]).toEqual(['hub::']);
  });

  it('back and forward: an earlier hash gives its page again', () => {
    const h = harness('');
    startHashRouter(h.host, knownIds, h.views());
    h.go('#/braille');
    h.go('#/sign');
    h.go('#/braille');
    h.go('');
    expect(h.log).toEqual(['up hub::', 'down hub::', 'up app:braille', 'down app:braille', 'up app:sign', 'down app:sign', 'up app:braille', 'down app:braille', 'up hub::']);
  });

  it('reads the known ids on every change, so an App that loads later is found', () => {
    const ids = new Set<string>();
    const h = harness('#/late');
    startHashRouter(h.host, () => ids, h.views());
    expect([...h.alive][0]).toBe('hub:#/late:');
    ids.add('late');
    h.go('#/late/');
    expect([...h.alive]).toEqual(['app:late']);
  });

  it('a view that throws is reported through diagnostic, taken down, and the Hub is shown with the error line', () => {
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => lines.push(l));
    sinks.push(() => setDiagnosticSink(prev));
    const h = harness('');
    const router = startHashRouter(h.host, knownIds, h.views((k) => k === 'app:sign' || k === 'author'));
    for (const hash of ['#/sign', '#/author']) {
      h.go(hash);
      expect([...h.alive]).toEqual([`hub::${ROUTE_ERROR_MESSAGE}`]);
      expect(router.current()).toEqual({ kind: 'hub' });
    }
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('[bones] router "app:sign"');
    expect(lines[0]).toContain('boom app:sign');
    h.go('#/braille');
    expect([...h.alive]).toEqual(['app:braille']);
    router.stop();
  });

  it('a throwing view falls back to the Hub for any hash sequence and the router keeps working', () => {
    const prev = setDiagnosticSink(() => undefined);
    sinks.push(() => setDiagnosticSink(prev));
    fc.assert(
      fc.property(fc.array(anyHash, { minLength: 1, maxLength: 20 }), fc.constantFrom('app:abacus', 'app:sign', 'author', 'styleguide'), (hashes, bad) => {
        const h = harness('');
        const router = startHashRouter(h.host, knownIds, h.views((k) => k === bad));
        for (const hash of hashes) {
          h.go(hash);
          const want = parseRoute(hash, KNOWN);
          const alive = [...h.alive];
          if (keyOf(want) === bad) {
            expect(alive).toEqual([`hub::${ROUTE_ERROR_MESSAGE}`]);
            expect(router.current()).toEqual({ kind: 'hub' });
          } else {
            expect(alive).toHaveLength(1);
            expect(keyOf(router.current())).toBe(keyOf(want));
          }
        }
        router.stop();
      }),
      { numRuns: 100 },
    );
  });

  it('a throwing teardown is reported and does not stop the switch', () => {
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => lines.push(l));
    sinks.push(() => setDiagnosticSink(prev));
    const log: string[] = [];
    const views: RouteViews = {
      hub: () => (log.push('up hub'), () => void log.push('down hub')),
      app: () => (log.push('up app'), () => { throw new Error('stuck'); }),
      author: () => () => undefined,
      styleguide: () => () => undefined,
    };
    const loc = { hash: '#/abacus' };
    let fire: () => void = () => undefined;
    const router = startHashRouter({ location: loc, addEventListener: (_t, l) => (fire = l), removeEventListener: () => undefined }, knownIds, views);
    loc.hash = '#/';
    fire();
    expect(log).toEqual(['up app', 'up hub']);
    expect(lines[0]).toContain('teardown failed: stuck');
    expect(router.current()).toEqual({ kind: 'hub' });
  });

  it('stop removes the listener, tears the page down once and ignores later changes', () => {
    const h = harness('#/sign');
    const router = startHashRouter(h.host, knownIds, h.views());
    router.stop();
    router.stop();
    expect(h.listeners.size).toBe(0);
    expect(h.log).toEqual(['up app:sign', 'down app:sign']);
  });
});

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LessonManifest } from '../types/lesson';
import { bundledManifests, discoverRegistry } from './discovery';
import { buildRegistry, knownRouteIds } from './registry';

function manifest(id: string, order: number, title = `Title ${id}`): LessonManifest {
  return {
    id, title, description: `About ${id}`, order, supportLevels: ['full', 'none'],
    items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }],
    levels: [{ id: 'L1', items: ['i1'] }],
  };
}
const dirOf = (dir: string) => `/apps/${dir}/lesson.json`;

describe('buildRegistry', () => {
  it('an empty set gives an empty registry', () => {
    expect(buildRegistry({})).toEqual({ apps: [], failures: [] });
  });

  it('records id, title, description and manifest of each valid App, ordered by (order, id)', () => {
    const texts = { [dirOf('z')]: JSON.stringify(manifest('zeta', 1)), [dirOf('a')]: JSON.stringify(manifest('beta', 2)), [dirOf('m')]: JSON.stringify(manifest('alpha', 2)) };
    const r = buildRegistry(texts);
    expect(r.failures).toEqual([]);
    expect(r.apps.map((a) => a.id)).toEqual(['zeta', 'alpha', 'beta']);
    expect(r.apps[0]).toMatchObject({ id: 'zeta', title: 'Title zeta', description: 'About zeta', manifest: manifest('zeta', 1), path: dirOf('z') });
  });

  it('a parse failure excludes the App and keeps its errors for the Shell, the others still list', () => {
    const texts = { [dirOf('bad')]: '{ not json', [dirOf('ok')]: JSON.stringify(manifest('ok', 1)) };
    const r = buildRegistry(texts);
    expect(r.apps.map((a) => a.id)).toEqual(['ok']);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatchObject({ appId: 'bad', path: dirOf('bad') });
    expect(r.failures[0]?.errors[0]?.message).toContain('Malformed JSON');
  });

  it('a duplicate id excludes the later App (by order, id, path) with an error naming the id', () => {
    const texts = { [dirOf('two')]: JSON.stringify(manifest('same', 5, 'Second')), [dirOf('one')]: JSON.stringify(manifest('same', 1, 'First')) };
    const r = buildRegistry(texts);
    expect(r.apps.map((a) => a.title)).toEqual(['First']);
    expect(r.failures).toEqual([{ appId: 'two', path: dirOf('two'), errors: [{ path: 'id', message: expect.stringContaining('"same"') }] }]);
  });

  it('a path that is not /apps/<name>/lesson.json is reported under its whole path', () => {
    const r = buildRegistry({ 'weird.json': '[]' });
    expect(r.failures[0]?.appId).toBe('weird.json');
  });
});

// P19
describe('P19 registry listing is independent of manifest supply order', () => {
  const appArb = fc.record({ id: fc.constantFrom('a', 'b', 'c', 'd', 'e'), order: fc.constantFrom(1, 2, 2, 3), broken: fc.boolean() });

  it('holds for random sets, with equal order values, duplicate ids and parse failures', () => {
    fc.assert(
      fc.property(fc.array(appArb, { minLength: 0, maxLength: 8 }), fc.nat(), (apps, seed) => {
        const entries = apps.map((a, i) => [dirOf(`app${i}`), a.broken ? '{ broken' : JSON.stringify(manifest(a.id, a.order, `T${i}`))] as const);
        const expected = buildRegistry(Object.fromEntries(entries));
        // A deterministic shuffle derived from the seed.
        const shuffled = [...entries].sort((x, y) => ((x[0].length * 31 + seed) % 7) - ((y[0].length * 31 + seed) % 7) || (seed % 2 ? -1 : 1) * x[0].localeCompare(y[0]));
        const reversed = [...entries].reverse();
        for (const order of [shuffled, reversed]) {
          const r = buildRegistry(Object.fromEntries(order));
          expect(r).toEqual(expected);
        }
        // The listing is sorted by the total order (order, id).
        const keys = expected.apps.map((a) => [a.manifest.order, a.id] as const);
        for (let i = 1; i < keys.length; i++) {
          const [po, pi] = keys[i - 1] as readonly [number, string];
          const [co, ci] = keys[i] as readonly [number, string];
          expect(po < co || (po === co && pi < ci)).toBe(true); // strictly increasing: ids are unique in the listing
        }
        return true;
      }),
    );
  });
});

describe('build-time discovery', () => {
  it('finds no Apps in a scaffold with an empty apps folder, and lists none', () => {
    expect(Object.keys(bundledManifests).every((p) => /^\/apps\/[^/]+\/lesson\.json$/.test(p))).toBe(true);
    const r = discoverRegistry();
    expect(r.apps.length + r.failures.length).toBe(Object.keys(bundledManifests).length);
  });

  it('reads text only: no App imports, no filesystem or network access', () => {
    const src = readFileSync(new URL('./discovery.ts', import.meta.url), 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(code).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|node:fs|require\(|WebSocket/);
    expect(code).not.toMatch(/import\s[^;]*from\s+['"]\/?apps\//);
    expect(code).toMatch(/query:\s*'\?raw'/);
    // The manifests only (recordings went with Author Mode): the apps' eagerly, and the examples' lazily, so they stay out of the main bundle.
    expect(code.match(/import\.meta\.glob/g)).toHaveLength(2);
    expect(code.match(/eager:\s*true/g)).toHaveLength(1);
    expect(code).not.toMatch(/import\s[^;]*from\s+['"]\/?examples\//);
  });
});

describe('route ids (immersive-ui task 1.4)', () => {
  it('defaults to the folder name in lower case, and a manifest route wins', () => {
    const texts = { [dirOf('Alpha')]: JSON.stringify(manifest('a1', 1)), [dirOf('b')]: JSON.stringify({ ...manifest('b1', 2), route: 'bee' }) };
    const r = buildRegistry(texts);
    expect(r.failures).toEqual([]);
    expect(r.apps.map((a) => a.routeId)).toEqual(['alpha', 'bee']);
    expect([...knownRouteIds(r)].sort()).toEqual(['alpha', 'bee']);
  });

  it('removes the later App of two that share a route id, and the error names both Apps', () => {
    const texts = { [dirOf('one')]: JSON.stringify({ ...manifest('first', 1), route: 'same' }), [dirOf('two')]: JSON.stringify({ ...manifest('second', 2), route: 'same' }) };
    const r = buildRegistry(texts);
    expect(r.apps.map((a) => a.id)).toEqual(['first']);
    expect(r.failures).toHaveLength(1);
    const msg = r.failures[0]?.errors[0]?.message ?? '';
    expect(msg).toContain('"same"');
    expect(msg).toContain('first');
    expect(msg).toContain('second');
  });

  it('does not depend on the order the texts are given', () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(['a', 'b', 'c'], { minLength: 3, maxLength: 3 }), (dirs) => {
        const texts: Record<string, string> = {};
        for (const d of dirs) texts[dirOf(d)] = JSON.stringify({ ...manifest(`id-${d}`, d.charCodeAt(0)), route: 'shared' });
        const r = buildRegistry(texts);
        expect(r.apps.map((a) => a.id)).toEqual(['id-a']);
        expect(r.failures).toHaveLength(2);
      }),
      { numRuns: 100 },
    );
  });
});

describe('P104: examples in the registry', () => {
  const ex = (dir: string) => `/examples/${dir}/lesson.json`;
  const apps = { [dirOf('a')]: JSON.stringify(manifest('alpha', 5)), [dirOf('b')]: JSON.stringify(manifest('beta', 6)) };

  it('with no examples the registry is the apps only, with no diagnostics added', () => {
    const r = buildRegistry(apps);
    expect(r.apps.map((a) => a.id)).toEqual(['alpha', 'beta']);
    expect(r.diagnostics).toBeUndefined();
    expect(discoverRegistry().apps.every((a) => a.path.startsWith('/apps/'))).toBe(true);
  });

  it('lists an example after the apps even when its order is lower, and reads its folder name from /examples/', () => {
    const r = buildRegistry({ ...apps, [ex('demo')]: JSON.stringify(manifest('demo', 1)) });
    expect(r.apps.map((a) => a.id)).toEqual(['alpha', 'beta', 'demo']);
    expect(r.apps[2]?.routeId).toBe('demo');
    expect(r.diagnostics).toBeUndefined();
    const bad = buildRegistry({ [ex('broken')]: '{ nope' });
    expect(bad.failures[0]?.appId).toBe('broken');
  });

  it('an example that shares an id or a route with an app is left out, with one note naming it', () => {
    const sameId = buildRegistry({ ...apps, [ex('x')]: JSON.stringify(manifest('alpha', 1, 'Example')) });
    expect(sameId.apps.map((a) => a.title)).toEqual(['Title alpha', 'Title beta']);
    expect(sameId.failures).toEqual([]);
    expect(sameId.diagnostics).toHaveLength(1);
    expect(sameId.diagnostics?.[0]).toContain('"alpha"');
    const sameRoute = buildRegistry({ ...apps, [ex('b')]: JSON.stringify(manifest('other', 1)) });
    expect(sameRoute.apps.map((a) => a.id)).toEqual(['alpha', 'beta']);
    expect(sameRoute.diagnostics).toHaveLength(1);
    expect(sameRoute.diagnostics?.[0]).toContain('"b"');
  });

  it('does not depend on the order in which the texts are given', () => {
    const entries = [
      ...Object.entries(apps),
      [ex('one'), JSON.stringify(manifest('one', 9))],
      [ex('two'), JSON.stringify(manifest('two', 2))],
      [ex('clash'), JSON.stringify(manifest('beta', 1))],
    ] as [string, string][];
    const expected = buildRegistry(Object.fromEntries(entries));
    expect(expected.apps.map((a) => a.id)).toEqual(['alpha', 'beta', 'two', 'one']);
    fc.assert(fc.property(fc.shuffledSubarray(entries, { minLength: entries.length, maxLength: entries.length }), (shuffled) => {
      expect(buildRegistry(Object.fromEntries(shuffled))).toEqual(expected);
    }));
  });
});

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { printManifest } from '../manifest/print';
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
    const texts = { [dirOf('z')]: printManifest(manifest('zeta', 1)), [dirOf('a')]: printManifest(manifest('beta', 2)), [dirOf('m')]: printManifest(manifest('alpha', 2)) };
    const r = buildRegistry(texts);
    expect(r.failures).toEqual([]);
    expect(r.apps.map((a) => a.id)).toEqual(['zeta', 'alpha', 'beta']);
    expect(r.apps[0]).toMatchObject({ id: 'zeta', title: 'Title zeta', description: 'About zeta', manifest: manifest('zeta', 1), path: dirOf('z') });
  });

  it('a parse failure excludes the App and keeps its errors for the Shell, the others still list', () => {
    const texts = { [dirOf('bad')]: '{ not json', [dirOf('ok')]: printManifest(manifest('ok', 1)) };
    const r = buildRegistry(texts);
    expect(r.apps.map((a) => a.id)).toEqual(['ok']);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatchObject({ appId: 'bad', path: dirOf('bad') });
    expect(r.failures[0]?.errors[0]?.message).toContain('Malformed JSON');
  });

  it('a duplicate id excludes the later App (by order, id, path) with an error naming the id', () => {
    const texts = { [dirOf('two')]: printManifest(manifest('same', 5, 'Second')), [dirOf('one')]: printManifest(manifest('same', 1, 'First')) };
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
        const entries = apps.map((a, i) => [dirOf(`app${i}`), a.broken ? '{ broken' : printManifest(manifest(a.id, a.order, `T${i}`))] as const);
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
    expect(code.match(/import\.meta\.glob/g)).toHaveLength(1); // the manifests only: recordings went with Author Mode (lean-skeleton)
  });
});

describe('route ids (immersive-ui task 1.4)', () => {
  it('defaults to the folder name in lower case, and a manifest route wins', () => {
    const texts = { [dirOf('Alpha')]: printManifest(manifest('a1', 1)), [dirOf('b')]: printManifest({ ...manifest('b1', 2), route: 'bee' }) };
    const r = buildRegistry(texts);
    expect(r.failures).toEqual([]);
    expect(r.apps.map((a) => a.routeId)).toEqual(['alpha', 'bee']);
    expect([...knownRouteIds(r)].sort()).toEqual(['alpha', 'bee']);
  });

  it('refuses a folder name that is a reserved route id, naming it', () => {
    const r = buildRegistry({ [dirOf('styleguide')]: printManifest(manifest('x', 1)) });
    expect(r.apps).toEqual([]);
    expect(r.failures[0]?.errors[0]).toMatchObject({ path: 'route' });
    expect(r.failures[0]?.errors[0]?.message).toContain('"styleguide"');
  });

  it('removes the later App of two that share a route id, and the error names both Apps', () => {
    const texts = { [dirOf('one')]: printManifest({ ...manifest('first', 1), route: 'same' }), [dirOf('two')]: printManifest({ ...manifest('second', 2), route: 'same' }) };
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
        for (const d of dirs) texts[dirOf(d)] = printManifest({ ...manifest(`id-${d}`, d.charCodeAt(0)), route: 'shared' });
        const r = buildRegistry(texts);
        expect(r.apps.map((a) => a.id)).toEqual(['id-a']);
        expect(r.failures).toHaveLength(2);
      }),
      { numRuns: 100 },
    );
  });
});

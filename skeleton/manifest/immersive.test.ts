import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_INFO_CHARS, ROUTE_ID_PATTERN } from '../constants';
import type { LessonManifest } from '../types/lesson';
import { bundledManifests, discoverRegistry } from '../shell/discovery';
import { knownRouteIds } from '../shell/registry';
import { parseManifest } from './parse';
import { printManifest } from './print';

const ctx = { recordingPaths: new Set(['recordings/a.json']) };
type Doc = Record<string, unknown>;
const base = (): Doc => ({
  id: 'demo', title: 'Demo', description: 'A demo', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', recording: 'recordings/a.json', pass: { consecutiveCorrect: 2 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

const routeArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,23}$/).filter((r) => r !== 'author' && r !== 'styleguide');
const infoArb = fc.string({ minLength: 1, maxLength: MAX_INFO_CHARS }).filter((s) => s.trim().length > 0 && s.trim().length <= MAX_INFO_CHARS);

const manifestArb: fc.Arbitrary<LessonManifest> = fc
  .record({ route: fc.option(routeArb, { nil: undefined }), infoSheet: fc.option(infoArb, { nil: undefined }), cameraFreePath: fc.option(fc.boolean(), { nil: undefined }) })
  .map((r) => {
    const m = parseManifest(JSON.stringify(base()), ctx);
    if (!m.ok) throw new Error(JSON.stringify(m.errors));
    return { ...m.manifest, ...(r.route !== undefined ? { route: r.route } : {}), ...(r.infoSheet !== undefined ? { infoSheet: r.infoSheet } : {}), ...(r.cameraFreePath !== undefined ? { cameraFreePath: r.cameraFreePath } : {}) };
  });

describe('P33: manifest fields route, infoSheet, cameraFreePath', () => {
  it('parse(print(m)) equals m, with and without the fields', () => {
    fc.assert(
      fc.property(manifestArb, (m) => {
        const r = parseManifest(printManifest(m), ctx);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.manifest).toEqual(m);
      }),
      { numRuns: 200 },
    );
  });

  it('accepts a valid route and rejects anything that is not a route id, with the path', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (route) => {
        const r = parse({ ...base(), route });
        const valid = ROUTE_ID_PATTERN.test(route) && route !== 'author' && route !== 'styleguide';
        expect(r.ok).toBe(valid);
        if (!r.ok) expect(r.errors.some((e) => e.path === 'route')).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('rejects the reserved ids and a non-string route', () => {
    for (const route of ['author', 'styleguide']) expect(errorsOf({ ...base(), route }).map((e) => e.path)).toContain('route');
    for (const route of [1, true, null, ['x']]) expect(errorsOf({ ...base(), route }).map((e) => e.path)).toContain('route');
  });

  it('rejects an empty or over-long infoSheet and a non-string one, naming the path', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: MAX_INFO_CHARS + 50 }), (infoSheet) => {
        const r = parse({ ...base(), infoSheet });
        const valid = infoSheet.trim().length > 0 && infoSheet.trim().length <= MAX_INFO_CHARS;
        expect(r.ok).toBe(valid);
        if (!r.ok) expect(r.errors.some((e) => e.path === 'infoSheet')).toBe(true);
      }),
      { numRuns: 200 },
    );
    expect(errorsOf({ ...base(), infoSheet: 5 }).map((e) => e.path)).toContain('infoSheet');
  });

  it('accepts exactly a boolean cameraFreePath', () => {
    expect(parse({ ...base(), cameraFreePath: true }).ok).toBe(true);
    expect(parse({ ...base(), cameraFreePath: false }).ok).toBe(true);
    for (const v of ['yes', 1, null]) expect(errorsOf({ ...base(), cameraFreePath: v }).map((e) => e.path)).toContain('cameraFreePath');
  });

  it('accepts exactly a boolean hidden, and print then parse keeps it', () => {
    expect(parse({ ...base(), hidden: true }).ok).toBe(true);
    for (const v of ['yes', 1, null]) expect(errorsOf({ ...base(), hidden: v }).map((e) => e.path)).toContain('hidden');
    fc.assert(fc.property(fc.boolean(), (hidden) => {
      const r = parse({ ...base(), hidden });
      if (!r.ok) return false;
      const again = parseManifest(printManifest(r.manifest), ctx);
      return again.ok && again.manifest.hidden === hidden;
    }), { numRuns: 100 });
  });

  it('every real apps/*/lesson.json still parses and gets a route id from its folder', () => {
    const registry = discoverRegistry();
    expect(registry.failures).toEqual([]);
    expect(Object.keys(bundledManifests).length).toBe(registry.apps.length);
    const ids = [...knownRouteIds(registry)].sort();
    expect(ids).toEqual(expect.arrayContaining(['abacus', 'braille', 'ghostwriter', 'sign']));
    for (const app of registry.apps) expect(app.routeId).toBe((app.manifest.route ?? /^\/apps\/([^/]+)\//.exec(app.path)![1]!).toLowerCase());
  });
});

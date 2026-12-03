// @vitest-environment jsdom
// rib-xylophone task 1: the examples switch. P104 (route part) and P105 (nothing changes with no flag), on the real lesson files.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundledManifests, discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel } from '../skeleton/shell/home';
import { knownRouteIds } from '../skeleton/shell/registry';
import { parseRoute } from '../skeleton/shell/router';
import { hubLayout } from '../skeleton/stage/hubLayout';

const root = join(import.meta.dirname, '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const exampleNames = readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const extra = Object.fromEntries(exampleNames.map((n) => [`/examples/${n}/lesson.json`, read(`examples/${n}/lesson.json`)]));

describe('P104 (route part): an example route works only with the flag', () => {
  it('the real examples exist and parse', () => {
    expect(exampleNames).toContain('rib-xylophone');
    expect(discoverRegistry(extra).failures).toEqual([]);
  });

  it('without the flag the example route is unknown (the Hub with the locked-door line)', () => {
    const known = knownRouteIds(discoverRegistry());
    expect(parseRoute('#/rib-xylophone', known)).toEqual({ kind: 'unknown', hash: '#/rib-xylophone' });
  });

  it('with the flag the example route is an app route, and it is listed after the two apps', () => {
    const registry = discoverRegistry(extra);
    expect(parseRoute('#/rib-xylophone', knownRouteIds(registry))).toEqual({ kind: 'app', id: 'rib-xylophone' });
    expect(buildHomeModel(registry).apps.map((a) => a.id)).toEqual(['abacus', 'run', 'rib-xylophone']);
  });
});

describe('P105: with no flag nothing changes', () => {
  it('the Hub has exactly the doors of Phantom Abacus and Photo Run', () => {
    const registry = discoverRegistry();
    expect(registry.failures).toEqual([]);
    expect(registry.diagnostics).toBeUndefined();
    expect(buildHomeModel(registry).apps.map((a) => [a.id, a.title])).toEqual([['abacus', 'Phantom Abacus'], ['run', 'Photo Run']]);
  });

  it('no manifest text of an example is bundled', () => {
    expect(Object.keys(bundledManifests).filter((p) => p.includes('/examples/'))).toEqual([]);
    expect(Object.keys(bundledManifests).every((p) => p.startsWith('/apps/'))).toBe(true);
  });

  it('the host entry and the discovery file reach examples/ only through lazy globs', () => {
    for (const file of ['src/main.ts', 'skeleton/shell/discovery.ts']) {
      const text = read(file);
      const globs = [...text.matchAll(/import\.meta\.glob(?:<[^>]*>)?\(\s*'(\/examples\/[^']+)'\s*(?:,\s*(\{[^}]*\}))?\s*\)/g)];
      expect(globs.length, file).toBeGreaterThan(0);
      for (const g of globs) expect(g[2] ?? '', `${file}: ${g[1]}`).not.toMatch(/eager\s*:\s*true/);
      // Any other mention of examples/ as an import path would load it for everyone.
      expect(text.replace(/import\.meta\.glob[^;]*;/g, ''), file).not.toMatch(/from\s+'[^']*examples\//);
    }
  });

  it('the host entry loads examples only when the flag is on', () => {
    const main = read('src/main.ts');
    expect(main).toMatch(/examplesEnabled\(window\.location\.search\)/);
    expect(main).toMatch(/examplesEnabled\(window\.location\.search\)\)\s*\{\s*void loadExamples\(\)/);
  });
});

describe('The Hub with three doors (flag on)', () => {
  it('the Hub places one door per app, so three doors fit at 1280x720 and 360x640 without scrolling', () => {
    const count = buildHomeModel(discoverRegistry(extra)).apps.length;
    expect(count).toBe(3);
    for (const [w, h] of [[1280, 720], [360, 640]] as const) {
      const l = hubLayout(w, h, count);
      expect(l.doors, `${w}x${h}`).toHaveLength(3);
      expect(l.scrolls, `${w}x${h}`).toBe(false);
      for (const d of l.doors) {
        expect(d.w).toBeGreaterThanOrEqual(120);
        expect(d.h).toBeGreaterThanOrEqual(100);
      }
    }
  });
});

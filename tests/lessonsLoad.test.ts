// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';
import { buildRegistry } from '../skeleton/shell/registry';

// first-run-fixes P-F1: every real apps/*/lesson.json must load through the registry the home page uses.
//
// DO NOT REMOVE OR WEAKEN THIS FILE. On the first real run the home page listed Phantom Abacus under "Apps that could not be loaded" ("items[0].demo: Unknown field
// "demo""), while every test was green, because no test loaded the real files the way the page does (one abacus test even filtered those very errors out). This
// file is what stops a lesson that fails to load from shipping again. It discovers the apps from the folders on disk, not from a list, so a new app is covered
// without editing it. It calls `discoverRegistry`, the function the page calls (Vite's build-time globs of `/apps/*/lesson.json` and the recordings). Do not add a
// filter for "expected" errors: an unloadable lesson is a failure, whatever the reason.

const appsDir = `${join(import.meta.dirname, '../apps')}/`;
const appFolders = (): string[] => readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(`${appsDir}${e.name}/lesson.json`)).map((e) => e.name).sort();

type Failures = ReturnType<typeof discoverRegistry>['failures'];
/** One line for each error: the app id, the file, the path inside it and the message, so a failure says what to fix. */
const describeFailures = (failures: Failures): string[] => failures.flatMap((f) => f.errors.map((e) => `${f.appId} (${f.path}): ${e.path === '' ? '(file)' : e.path}: ${e.message}`));

describe('every real lesson.json loads through the registry the home page uses (P-F1)', () => {
  it('has no failures, and every app folder is a registered app, with the featured app first', () => {
    const registry = discoverRegistry();
    expect(describeFailures(registry.failures), 'Apps that could not be loaded').toEqual([]);
    expect(registry.apps.map((a) => a.path.split('/')[2]).sort()).toEqual(appFolders());
    expect(registry.apps.length).toBeGreaterThanOrEqual(4);
    expect(registry.apps[0]?.manifest.featured).toBe(true);
    expect(registry.featuredId).toBe(registry.apps[0]?.id);
  });

  it('loads each of the four apps of this project, by name', () => {
    const registry = discoverRegistry();
    for (const id of ['abacus', 'sign', 'ghostwriter', 'braille']) expect(registry.apps.some((a) => a.id === id), id).toBe(true);
    expect(registry.apps[0]?.id).toBe('abacus'); // Phantom Abacus is the featured, first app
  });

  // The negative control: the same kind of break the first run found (an item field the parser does not know) must be reported, naming the item field. It shows
  // that the test above can fail, and that `describeFailures` says where.
  it('reports a lesson that does not load, naming its app, file and the field', () => {
    const path = '/apps/abacus/lesson.json';
    const text = readFileSync(`${appsDir}abacus/lesson.json`, 'utf8');
    const broken = JSON.parse(text) as { items: Record<string, unknown>[] };
    broken.items[0]!['demo'] = 42;
    const registry = buildRegistry({ [path]: JSON.stringify(broken) }, { recordingPaths: new Set() });
    expect(registry.apps).toEqual([]);
    const lines = describeFailures(registry.failures);
    expect(lines.some((l) => l.startsWith(`abacus (${path}): items[0].demo`))).toBe(true);
    // The same file, unbroken, loads.
    expect(buildRegistry({ [path]: text }, { recordingPaths: new Set() }).failures).toEqual([]);
  });

  it('reports an unknown field and a file that is not JSON in the same way', () => {
    const text = readFileSync(`${appsDir}ghostwriter/lesson.json`, 'utf8');
    const extra = JSON.stringify({ ...JSON.parse(text), requiresCitations: true });
    const registry = buildRegistry({ '/apps/ghostwriter/lesson.json': extra, '/apps/bad/lesson.json': '{ not json' }, { recordingPaths: new Set() });
    const lines = describeFailures(registry.failures);
    expect(lines.some((l) => l.startsWith('ghostwriter (/apps/ghostwriter/lesson.json): requiresCitations: Unknown field'))).toBe(true);
    expect(lines.some((l) => l.startsWith('bad (/apps/bad/lesson.json): (file): Malformed JSON'))).toBe(true);
  });
});

describe('the home page for the real registry (the page the first run showed)', () => {
  function render() {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    const model = buildHomeModel(discoverRegistry(), () => false);
    renderHome(document, root, model, { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
    return { root, model };
  }

  it('has no failures and two app cards in its model, abacus first, then Photo Run', () => {
    const { model } = render();
    expect(describeFailures(model.failures)).toEqual([]);
    expect(model.apps.map((a) => a.id)).toEqual(['abacus', ...model.apps.map((a) => a.id).filter((id) => id !== 'abacus')]);
    expect(model.apps.map((a) => a.id)).toEqual(['abacus', 'run']);
    expect(model.featured?.id).toBe('abacus');
  });

  it('renders the two doors (Phantom Abacus, then Photo Run), no author door (screens-look), and no "Apps that could not be loaded" panel', () => {
    const { root } = render();
    const cards = [...root.querySelectorAll<HTMLElement>('a.bones-door')];
    expect(cards.map((c) => c.dataset['app'])).toEqual(['abacus', 'run']);
    expect(root.textContent).not.toContain('Make your own lesson');
    expect(root.textContent).not.toContain('Apps that could not be loaded');
    expect(root.querySelector('.bones-problem-list')).toBeNull();
    expect(root.querySelector('#bones-problems-title')).toBeNull();
  });

  it('hidden apps are not on the hub but still load through the registry', () => {
    const registry = discoverRegistry();
    const hidden = registry.apps.filter((a) => a.manifest.hidden === true).map((a) => a.id);
    expect(hidden.length).toBeGreaterThan(0);
    const { root, model } = render();
    for (const id of hidden) {
      expect(registry.apps.some((a) => a.id === id), `${id} loads`).toBe(true);
      expect(model.apps.some((a) => a.id === id), `${id} not in home model`).toBe(false);
      expect(root.querySelector(`[data-app="${id}"]`), `${id} not on the hub`).toBeNull();
    }
  });

  it('shows the panel when a lesson fails, so the check above is really about that panel', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    const text = readFileSync(`${appsDir}abacus/lesson.json`, 'utf8');
    const broken = JSON.parse(text) as { items: Record<string, unknown>[] };
    broken.items[0]!['demo'] = 42;
    const registry = buildRegistry({ '/apps/abacus/lesson.json': JSON.stringify(broken) }, { recordingPaths: new Set() });
    renderHome(document, root, buildHomeModel(registry, () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
    // screens-look: the list is in the info sheet (a development build), never on the screen itself.
    expect(root.querySelector('dialog.bones-sheet')?.textContent).toContain('Apps that could not be loaded');
    expect(root.querySelector('.bones-problem-list')?.textContent).toContain('items[0].demo');
  });
});

describe('the check is part of `npm test`', () => {
  it('the test runner includes the tests folder, and no workaround filter for lesson errors is left in the tests', () => {
    const config = readFileSync(join(import.meta.dirname, '../vitest.config.ts'), 'utf8');
    expect(config).toMatch(/include:\s*\[[^\]]*\btests\b/);
    expect(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')).toMatch(/"test":\s*"vitest run"/);
    for (const name of readdirSync(import.meta.dirname).filter((n) => n.endsWith('.ts'))) {
      if (name === 'lessonsLoad.test.ts') continue; // this file names the filter it forbids
      expect(readFileSync(join(import.meta.dirname, name), 'utf8'), name).not.toMatch(/\bPENDING\b/);
    }
  });
});

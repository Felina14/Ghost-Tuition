import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';

// first-run-fixes task 1.1: the home page builds its registry with `discoverRegistry`. Every real apps/*/lesson.json must load through it.
// This is the page that showed "Apps that could not be loaded" on the first run. The test discovers the apps from the folders on disk, so a new
// app is covered without editing it. Do not remove it: it is what stops a lesson that fails to load from shipping (finished in task 7).

const appsDir = new URL('../apps/', import.meta.url).pathname;
const appFolders = (): string[] => readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(`${appsDir}${e.name}/lesson.json`)).map((e) => e.name).sort();

const describeFailures = (failures: ReturnType<typeof discoverRegistry>['failures']): string[] =>
  failures.flatMap((f) => f.errors.map((e) => `${f.appId} (${f.path}): ${e.path}: ${e.message}`));

describe('every real lesson.json loads through the registry the home page uses (P-F1)', () => {
  // Reproduction of first-run-fixes 1.1, 1.4, flipped to a normal test by task 3.5 (task 7 finishes this file).
  it('has no failures, and every app folder is a registered app, with the featured app first', () => {
    const registry = discoverRegistry();
    expect(describeFailures(registry.failures)).toEqual([]);
    expect(registry.apps.map((a) => a.path.split('/')[2]).sort()).toEqual(appFolders());
    expect(registry.apps[0]?.manifest.featured).toBe(true);
  });

  // Guard (passes today and after): the other three apps already load, so the blocker is abacus alone.
  it('sign, ghostwriter and braille load without errors', () => {
    const registry = discoverRegistry();
    const others = registry.failures.filter((f) => f.appId !== 'abacus');
    expect(describeFailures(others)).toEqual([]);
    for (const id of ['sign', 'ghostwriter', 'braille']) expect(registry.apps.some((a) => a.id === id), id).toBe(true);
  });
});

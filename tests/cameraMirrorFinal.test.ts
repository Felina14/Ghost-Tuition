// camera-mirror-fix, task 7 (final checks): the audit that keeps the spec's promises true. It reads the repository's test and source files and checks that the
// bug-condition tests were all flipped, that each correctness property has a test, and that the boundaries hold. It needs no camera, microphone or network.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const rel = (p: string): string => p.slice(root.length + 1);

function files(dir: string, test: boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist') return [];
    if (statSync(path).isDirectory()) return files(path, test);
    const isTest = /\.test\.ts$/.test(name);
    return /\.(ts|css)$/.test(name) && isTest === test ? [path] : [];
  });
}
const text = (p: string): string => readFileSync(p, 'utf8');
const testFiles = [...files(join(root, 'skeleton'), true), ...files(join(root, 'apps'), true), ...files(join(root, 'tests'), true)];
const skeletonSources = files(join(root, 'skeleton'), false);
const appSources = files(join(root, 'apps'), false);
/** The files this spec added to `/skeleton`. */
const NEW_SKELETON = ['skeleton/tracker/convention.ts', 'skeleton/ui/components/airSwitch.ts', 'skeleton/ui/components/statusCard.ts', 'skeleton/ui/components/dock.ts'].map((p) => join(root, p));
/** The tests this spec added: the ones that say so. */
const mirrorTests = testFiles.filter((f) => /camera-mirror-fix/.test(text(f)));
/** Comments and strings do not count as code for a "no `any`" check. */
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('7.1 the reproductions were flipped and every property has a test', () => {
  it('no test is an expected failure (`it.fails`) any more, and none carries a "repro of camera-mirror-fix" comment above a `.fails`', () => {
    const left: string[] = [];
    for (const f of testFiles) {
      if (f.endsWith('cameraMirrorFinal.test.ts')) continue;
      const lines = text(f).split('\n');
      lines.forEach((line, i) => {
        if (/\b(it|test)\.fails\(/.test(line)) left.push(`${rel(f)}:${i + 1}`);
      });
    }
    expect(left).toEqual([]);
  });

  it('P-M1 to P-M20 each have a test that names them', () => {
    const missing: string[] = [];
    for (let n = 1; n <= 20; n++) {
      const re = new RegExp(`P-M${n}\\b`);
      if (!mirrorTests.some((f) => re.test(text(f)))) missing.push(`P-M${n}`);
    }
    expect(missing).toEqual([]);
  });

  it('the spec added no skipped or todo test, and no property run count below the default of 100', () => {
    const bad: string[] = [];
    for (const f of mirrorTests) {
      if (f.endsWith('cameraMirrorFinal.test.ts')) continue;
      const code = stripComments(text(f));
      if (/\b(it|test|describe)\.(skip|todo|skipIf)\b/.test(code)) bad.push(`${rel(f)}: skipped`);
      for (const m of code.matchAll(/numRuns:\s*(\d+)/g)) if (Number(m[1]) < 100) bad.push(`${rel(f)}: numRuns ${m[1]}`);
    }
    expect(bad).toEqual([]);
    expect(text(join(root, 'tests/setup.ts'))).toMatch(/numRuns:\s*100\b/);
  });

  it('there are test files for the spec in every layer it touched', () => {
    expect(mirrorTests.length).toBeGreaterThanOrEqual(15);
  });
});

describe('7.2 P-M20: the one flip point and the boundary', () => {
  it('the boundary script passes', () => {
    const out = execFileSync('node', [join(root, 'scripts/check-boundaries.mjs')], { cwd: root, encoding: 'utf8' });
    expect(out).toContain('Boundary check passed');
  });

  it('no new skeleton file names an app, a sign, or a rod or bead', () => {
    for (const f of NEW_SKELETON) expect(text(f), rel(f)).not.toMatch(/abacus|soroban|\bsign\b|ghostwriter|braille|\brods?\b|\bbeads?\b/i);
  });

  it('nothing in /skeleton imports from /apps, and apps import the skeleton only through its public entry', () => {
    const importsOf = (s: string): string[] => [...stripComments(s).matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/g)].map((m) => m[1] as string);
    const fromApps = skeletonSources.filter((f) => importsOf(text(f)).some((spec) => /(^|\/)apps\//.test(spec)));
    expect(fromApps.map(rel)).toEqual([]);
    const deep = appSources.filter((f) => importsOf(text(f)).some((spec) => /skeleton\//.test(spec) && !/skeleton\/index$/.test(spec)));
    expect(deep.map(rel)).toEqual([]);
  });

  it('the new skeleton files and the public entry have no `any` type', () => {
    for (const f of [...NEW_SKELETON, join(root, 'skeleton/index.ts')]) expect(stripComments(text(f)), rel(f)).not.toMatch(/:\s*any\b|<any>|\bas any\b|\bany\[\]/);
  });

  it('the new files hold no secret, AWS client or credential', () => {
    const watched = [...NEW_SKELETON, join(root, 'skeleton/shell/shell.ts'), join(root, 'skeleton/shell/lessonScreen.ts'), join(root, 'tests/cameraMirrorAirMode.test.ts'), ...mirrorTests].filter((f) => !f.endsWith('cameraMirrorFinal.test.ts')); // this file holds the patterns it looks for
    for (const f of watched) expect(text(f), rel(f)).not.toMatch(/AKIA[0-9A-Z]{12}|aws[-_]?sdk|new\s+BedrockRuntimeClient|PRIVATE KEY|secret[_-]?access|api[_-]?key\s*[:=]/i);
  });

  it('the P-M6 scan exists: only the convention module and the preview rule flip x', () => {
    expect(text(join(root, 'tests/singleFlipPoint.test.ts'))).toMatch(/convention\.ts/);
  });
});

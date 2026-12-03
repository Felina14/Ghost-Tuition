// @vitest-environment jsdom
// true-skeleton P100 (task 8.1.1, Req 6.1 to 6.4): the new-app template. A sample app is built in a temporary folder inside the repository (a dot folder,
// so no walker, build or typecheck of the real tree sees it), checked with the boundary functions and the TypeScript compiler, run, and deleted.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppEvent, CheckResult, Interpreter, Item, WorkHost, WorkView } from '../skeleton/index';
import { parseManifest } from '../skeleton/manifest/parse';
import { checkDomain, checkFiles, crossAppImports, findDomainWords, readAppIds, readAppNames } from './check-boundaries.mjs';
import { appTemplate, scaffoldApp } from './scaffold-app.mjs';

const root = join(import.meta.dirname, '..');
const tmp = join(root, `.scaffold-tmp-${process.pid}-${Date.now()}`);
const appDir = join(tmp, 'apps', 'sample');
/** The public entry as seen from the sample app's folder, three levels under the repository root. */
const SKELETON = '../../../skeleton/index';
const FILES = ['checker.ts', 'theme.css', 'work/index.ts', 'index.ts', 'tests/checker.test.ts'];
const SAMPLE_MANIFEST = {
  id: 'sample', title: 'Sample', description: 'A sample lesson.', order: 9, inputs: ['touch'], supportLevels: ['full'],
  items: [{ id: 'i1', label: 'Show 2', pass: { consecutiveCorrect: 1 }, target: { answer: 2 } }], levels: [{ id: 'L1', items: ['i1'] }],
};

let created: string[] = [];
beforeAll(() => {
  mkdirSync(appDir, { recursive: true });
  writeFileSync(join(appDir, 'lesson.json'), JSON.stringify(SAMPLE_MANIFEST, null, 2));
  created = scaffoldApp(appDir, { skeleton: SKELETON }).created;
});
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

const read = (rel: string): string => readFileSync(join(appDir, rel), 'utf8');

describe('P100: the scaffold template', () => {
  it('creates the checker, theme, index, tests and the work area, and never overwrites a file', () => {
    expect(created.sort()).toEqual([...FILES].sort());
    writeFileSync(join(appDir, 'theme.css'), '/* mine */\n');
    const again = scaffoldApp(appDir, { skeleton: SKELETON });
    expect(again.created).toEqual([]);
    expect(again.skipped.sort()).toEqual([...FILES].sort());
    expect(read('theme.css')).toBe('/* mine */\n');
    writeFileSync(join(appDir, 'theme.css'), appTemplate('sample', { skeleton: SKELETON })['theme.css'] as string);
  });

  it('has work/index.ts with mountWork, and an index.ts that registers stageArt: { mountWork }', () => {
    expect(read('work/index.ts')).toMatch(/export function mountWork\(host: WorkHost\): WorkView/);
    expect(read('index.ts')).toMatch(/stageArt: \{ mountWork \}/);
    expect(read('index.ts')).toMatch(/registerApp\('sample'/);
  });

  it('imports only the public entry of the Skeleton, its own files and test packages', () => {
    for (const rel of FILES.filter((f) => f.endsWith('.ts'))) {
      for (const m of read(rel).matchAll(/from\s+'([^']+)'|import\s+'([^']+)'/g)) {
        const spec = (m[1] ?? m[2]) as string;
        const ok = spec.endsWith('skeleton/index') || spec.startsWith('./') || spec === '../checker' || spec === 'vitest' || spec === 'fast-check';
        expect(ok, `${rel}: ${spec}`).toBe(true);
        if (spec.endsWith('skeleton/index')) expect(spec, rel).toBe(rel.includes('/') ? `../${SKELETON}` : SKELETON);
      }
    }
  });

  it('passes the boundary functions as an app, and has no domain word, no app id and no app name', () => {
    // The files as they would sit in the repository, at apps/sample/.
    const files = FILES.map((rel) => ({ path: `apps/sample/${rel}`, text: read(rel).replaceAll(SKELETON, '../../skeleton/index') }));
    expect(checkFiles(files, readAppIds(root), readAppNames(root))).toEqual([]);
    expect(checkDomain(files)).toEqual([]);
    for (const f of files) {
      expect(findDomainWords(f.path, f.text, []), f.path).toEqual([]);
      expect(crossAppImports(f.path, f.text), f.path).toEqual([]);
      for (const id of readAppIds(root)) expect(f.text, `${f.path}: ${id}`).not.toMatch(new RegExp(`['"]${id}['"]|apps/${id}\\b`));
      for (const name of readAppNames(root)) expect(f.text, `${f.path}: ${name}`).not.toContain(name);
    }
    // The real template, with the default import path, is clean too.
    for (const [rel, text] of Object.entries(appTemplate('new-app'))) expect(findDomainWords(`apps/new-app/${rel}`, text, []), rel).toEqual([]);
  });

  it('typechecks with the repository settings', () => {
    // A tsconfig in the temporary folder that extends the repository's, so the sample is checked with the same strict settings and nothing else is. In the
    // repository the Vite client types (which declare `.css` imports) come in through the Skeleton's discovery module; here they are named directly.
    writeFileSync(join(tmp, 'tsconfig.json'), JSON.stringify({ extends: '../tsconfig.json', compilerOptions: { types: ['node', 'vite/client'] }, include: ['apps/sample/**/*.ts'] }));
    const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
    let output = '';
    try {
      execFileSync(process.execPath, [tsc, '--noEmit', '-p', join(tmp, 'tsconfig.json')], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      output = String((error as { stdout?: string }).stdout ?? error);
    }
    expect(output).toBe('');
  }, 120_000);

  it("passes its own generated tests", () => {
    const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
    const out = execFileSync(process.execPath, [vitest, 'run', '--dir', tmp, '--reporter=dot'], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    expect(out).toMatch(/Tests\s+3 passed/);
  }, 120_000);

  it('runs: the manifest parses, the checker judges with the three statuses, and the work area draws what is committed', async () => {
    expect(parseManifest(read('lesson.json')).ok).toBe(true);
    const checker = (await import(/* @vite-ignore */ join(appDir, 'checker.ts'))) as { interpreter: Interpreter<{ value: number }>; onAppEvent(e: AppEvent, i: Item | null): CheckResult | null };
    const item: Item = { id: 'i1', label: 'Show 2', pass: { consecutiveCorrect: 1 }, target: { answer: 2 } };
    let s = checker.interpreter.initial();
    for (const key of ['ArrowUp', 'ArrowUp']) s = checker.interpreter.step(s, { kind: 'key', t: 0, key }).state;
    const [event] = checker.interpreter.step(s, { kind: 'key', t: 0, key: 'Enter' }).events;
    expect(checker.onAppEvent(event!, item)).toEqual({ status: 'correct' });
    expect(checker.onAppEvent({ type: 'answered', payload: { value: 1 } }, item)?.status).toBe('mistake');
    expect(checker.onAppEvent({ type: 'answered', payload: { value: 1 } }, { ...item, target: {} })).toEqual({ status: 'uncertain' });

    const work = (await import(/* @vite-ignore */ join(appDir, 'work/index.ts'))) as { mountWork(host: WorkHost): WorkView };
    const element = document.createElement('div');
    const view = work.mountWork({ element } as never);
    view.update({ committed: checker.interpreter.committed(s), item: null, supportLevel: 'full', paused: false, display: null, mark: null, celebrate: false });
    expect(element.textContent).toBe('{"value":2}');
    view.destroy();
    expect(element.childElementCount).toBe(0);
  });
});

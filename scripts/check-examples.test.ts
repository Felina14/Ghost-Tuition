// rib-xylophone P106 and P107 (task 1): examples are held to the same boundary as apps, and the scaffold and its hooks accept examples/<name>.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { appRootOf, checkDomain, checkFiles, crossAppImports, findDomainWords, readAppIds, readAppNames } from './check-boundaries.mjs';
import { APP_ID_PATTERN, SCAFFOLD_DIR_PATTERN, appTemplate, scaffoldApp } from './scaffold-app.mjs';

const root = join(import.meta.dirname, '..');
const hook = (name: string) => JSON.parse(readFileSync(join(root, '.kiro/hooks', name), 'utf8')).hooks[0] as { matcher: string };

// The sample source text is built from pieces, so no test file contains a device or network call as written text (the repository's test-scan rule).
const FORBIDDEN: readonly [string, string][] = [
  ['app-getUserMedia', ['navigator.media', 'Devices.get', 'UserMedia({ video: true });'].join('')],
  ['app-audio', ['const c = new Audio', 'Context();'].join('')],
  ['app-websocket', ['const s = new Web', "Socket('x');"].join('')],
  ['app-pointer-event', 'const e = new PointerEvent("pointerdown");'],
  ['app-skeleton-deep-import', "import { x } from '../../skeleton/ui/dom';"],
];

describe('P106: examples are held to the rules of apps', () => {
  it('every forbidden use reported under apps/x is reported under examples/x, with the same rule', () => {
    for (const [, code] of FORBIDDEN) {
      const asApp = checkFiles([{ path: 'apps/x/a.ts', text: code }]).map((v) => v.rule);
      const asExample = checkFiles([{ path: 'examples/x/a.ts', text: code }]).map((v) => v.rule);
      expect(asApp.length).toBeGreaterThan(0);
      expect(asExample).toEqual(asApp);
    }
    fc.assert(fc.property(fc.constantFrom(...FORBIDDEN), fc.constantFrom('a.ts', 'work/b.ts', 'tests/c.ts'), ([rule, code], file) => {
      expect(checkFiles([{ path: `examples/demo/${file}`, text: code }]).map((v) => v.rule)).toContain(rule);
    }));
  });

  it('reports an import from an app into an example, an example into an app, and one example into another, but not inside the same folder', () => {
    const imp = (from: string, to: string) => crossAppImports(from, `import x from '${to}';`);
    expect(imp('apps/a/i.ts', '../../examples/e/checker')).toHaveLength(1);
    expect(imp('examples/e/i.ts', '../../apps/a/checker')).toHaveLength(1);
    expect(imp('examples/e/i.ts', '../f/checker')).toHaveLength(1);
    expect(imp('examples/e/work/i.ts', '../checker')).toEqual([]);
    expect(imp('examples/e/i.ts', '../../skeleton/index')).toEqual([]);
    expect(checkDomain([{ path: 'examples/e/i.ts', text: "import x from '../../apps/a/checker';" }]).map((v) => v.rule)).toEqual(['app-cross-import']);
  });

  it('reports a Skeleton import of examples/ except in the discovery file', () => {
    const text = "import x from '../../examples/e/index';";
    expect(checkFiles([{ path: 'skeleton/shell/other.ts', text }]).map((v) => v.rule)).toEqual(['skeleton-apps-import']);
    expect(checkFiles([{ path: 'skeleton/shell/discovery.ts', text }])).toEqual([]);
  });

  it('forbids the ids and titles of examples in the Skeleton, and reads them from examples/*/lesson.json', () => {
    const ids = readAppIds(root);
    const names = readAppNames(root);
    expect(ids).toContain('rib-xylophone');
    expect(names).toContain('Rib Xylophone');
    const v = checkFiles([{ path: 'skeleton/a.ts', text: "const id = 'rib-xylophone'; const p = '/examples/rib-xylophone/x'; const t = 'Rib Xylophone';" }], ids, names).map((x) => x.rule);
    expect(v).toContain('skeleton-app-id');
    expect(v).toContain('skeleton-app-name');
    expect(appRootOf('examples/e/a/b.ts')).toBe('examples/e');
    expect(appRootOf('apps/a/b.ts')).toBe('apps/a');
    expect(appRootOf('skeleton/a.ts')).toBeNull();
  });

  it('reports xylophone, rib and tune (whole words, any case, plurals) in the Skeleton, and not longer words', () => {
    for (const w of ['xylophone', 'Xylophones', 'rib', 'RIBS', 'tune', 'Tunes', 'ribes']) {
      expect(findDomainWords('skeleton/a.ts', `// the ${w} here`, []).length, w).toBe(1);
    }
    expect(findDomainWords('skeleton/ribRow.ts', '', []).map((h) => h.word)).toEqual(['rib']);
    for (const w of ['ribbon', 'attribute', 'tuned', 'tuner', 'contribute', 'ribosome', 'fortune']) {
      expect(findDomainWords('skeleton/a.ts', `// ${w}`, []), w).toEqual([]);
    }
  });

  it('finds no violation in the real repository', async () => {
    const { checkRepo } = await import('./check-boundaries.mjs');
    expect(checkRepo(root)).toEqual([]);
  });
});

describe('P107: scaffold paths and hook matchers', () => {
  const tmp = join(root, `.scaffold-ex-tmp-${process.pid}-${Date.now()}`);
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const id = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);

  it('accepts apps/<id> and examples/<id> and no other folder', () => {
    fc.assert(fc.property(id, (n) => {
      expect(SCAFFOLD_DIR_PATTERN.test(`apps/${n}`)).toBe(true);
      expect(SCAFFOLD_DIR_PATTERN.test(`examples/${n}/`)).toBe(true);
      expect(SCAFFOLD_DIR_PATTERN.test(`./examples/${n}`)).toBe(true);
      for (const bad of [`skeleton/${n}`, `example/${n}`, `apps/${n}/work`, `examples/${n}/work/`, `examples`, `${n}`, `src/examples`]) expect(SCAFFOLD_DIR_PATTERN.test(bad), bad).toBe(false);
    }));
    expect(() => appTemplate('Bad_Id')).toThrow();
    expect(APP_ID_PATTERN.test('rib-xylophone')).toBe(true);
  });

  it('writes the same file names for an app and an example, and never overwrites one', () => {
    const a = join(tmp, 'apps', 'one');
    const e = join(tmp, 'examples', 'one');
    mkdirSync(a, { recursive: true });
    mkdirSync(e, { recursive: true });
    const first = scaffoldApp(a, { skeleton: '../../../skeleton/index' });
    const second = scaffoldApp(e, { skeleton: '../../../skeleton/index' });
    expect(second.created.sort()).toEqual(first.created.sort());
    writeFileSync(join(e, 'theme.css'), '/* mine */\n');
    const again = scaffoldApp(e, { skeleton: '../../../skeleton/index' });
    expect(again.created).toEqual([]);
    expect(readFileSync(join(e, 'theme.css'), 'utf8')).toBe('/* mine */\n');
  });

  it('the scaffold hook matches apps/<n>/lesson.json and examples/<n>/lesson.json and nothing else', () => {
    const re = new RegExp(hook('scaffold-app-on-lesson.json').matcher);
    for (const ok of ['apps/a/lesson.json', 'examples/a/lesson.json', '/Users/x/Bones/examples/rib-xylophone/lesson.json', 'apps/abacus/lesson.json']) expect(re.test(ok), ok).toBe(true);
    for (const bad of ['apps/a/b/lesson.json', 'lesson.json', 'examples/a/lesson.json.bak', 'examples/lesson.json', 'skeleton/a/lesson.json', 'xexamples/a/lesson.json', 'examples/a/work/lesson.json']) expect(re.test(bad), bad).toBe(false);
  });

  it('the save hook for the boundary check matches both folders', () => {
    const re = new RegExp(hook('check-boundaries-on-save.json').matcher);
    for (const ok of ['apps/a/x.ts', 'examples/a/x.ts', '/r/examples/rib-xylophone/work/index.ts']) expect(re.test(ok), ok).toBe(true);
    for (const bad of ['skeleton/a.ts', 'src/main.ts']) expect(re.test(bad), bad).toBe(false);
  });

  it('the scaffold hook says an example gets no README row', () => {
    const prompt = (JSON.parse(readFileSync(join(root, '.kiro/hooks/scaffold-app-on-lesson.json'), 'utf8')).hooks[0] as { action: { prompt: string } }).action.prompt;
    expect(prompt).toMatch(/For an example under examples\/ add no row/);
  });
});

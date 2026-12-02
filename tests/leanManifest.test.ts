// lean-ui task 10.2 (P4, P16, P18): the manifests, the experimental Apps, the Skeleton boundary for the new files, the public API and the credential check.
// It lives in the host `tests/` folder because it reads the Apps' files and the spec, which `/skeleton` may not.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { knownRouteIds } from '../skeleton/shell/registry';

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

function walk(dir: string, keep: (p: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(full).isDirectory()) walk(full, keep, out);
    else if (keep(full)) out.push(full);
  }
  return out;
}

describe('P4: the Apps and their manifests', () => {
  const appFolders = readdirSync(join(root, 'apps')).filter((d) => existsSync(join(root, 'apps', d, 'lesson.json')));

  it('every real apps/*/lesson.json loads through discoverRegistry with no failures', () => {
    const reg = discoverRegistry();
    expect(reg.failures.map((f) => `${f.appId}: ${f.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`)).toEqual([]);
    expect(appFolders.length).toBeGreaterThanOrEqual(5);
    expect(reg.apps.map((a) => a.path.split('/')[2]).sort()).toEqual([...appFolders].sort());
    expect(knownRouteIds(reg).has('run')).toBe(true);
  });

  it('sets hidden: true on Bones Sign, Ghost Writer and Air Braille, and on no other App', () => {
    const hidden = (folder: string): unknown => (JSON.parse(read(`apps/${folder}/lesson.json`)) as { hidden?: unknown }).hidden;
    for (const f of ['sign', 'ghostwriter', 'braille']) expect(hidden(f), f).toBe(true);
    for (const f of appFolders.filter((x) => !['sign', 'ghostwriter', 'braille'].includes(x))) expect(hidden(f), f).not.toBe(true);
    const visible = discoverRegistry().apps.filter((a) => a.manifest.hidden !== true).map((a) => a.id);
    expect(visible).toEqual(['abacus', 'run']);
  });

  it('keeps every hidden App\'s code and tests', () => {
    for (const f of ['sign', 'ghostwriter', 'braille']) {
      expect(existsSync(join(root, 'apps', f, 'checker.ts')) || existsSync(join(root, 'apps', f, 'index.ts')), `${f} code`).toBe(true);
      expect(existsSync(join(root, 'apps', f, 'tests')), `${f} tests`).toBe(true);
    }
  });

  it('starts the Bones Sign README with the experimental line, and keeps its practice-companion sentence', () => {
    const readme = read('apps/sign/README.md');
    expect(readme.split('\n')[0]).toBe('Experimental: hidden from the hub and not part of the current release.');
    expect(readme).toMatch(/practice companion, not a replacement for Deaf teachers/);
  });
});

describe('P16: the new files keep the Skeleton boundary', () => {
  const NEW_FILES = [
    ...walk(join(root, 'skeleton/ambient'), () => true),
    ...['skeleton/stage/leanLayout.ts', 'skeleton/stage/leanLayout.test.ts', 'skeleton/stage/rect.ts', 'skeleton/stage/rect.test.ts', 'skeleton/ui/scene.ts', 'skeleton/ui/scene.test.ts', 'skeleton/ui/lean.css', 'skeleton/ui/lean.css.test.ts', 'skeleton/ui/components/leanFrame.ts', 'skeleton/ui/components/leanFrame.test.ts', 'skeleton/ui/components/toolsTray.ts', 'skeleton/ui/components/toolsTray.test.ts', 'skeleton/ui/components/motionToggle.ts', 'skeleton/leanConstants.test.ts', 'skeleton/shell/leanHub.test.ts', 'skeleton/shell/leanRoutes.test.ts', 'skeleton/shell/styleguide.ts', 'skeleton/shell/home.ts', 'skeleton/shell/shell.ts', 'skeleton/shell/lessonScreen.ts', 'skeleton/board/layout.ts', 'skeleton/board/render.ts'].map((p) => join(root, p)),
  ];

  it('has every one of the files it expects', () => {
    for (const f of NEW_FILES) expect(existsSync(f), relative(root, f)).toBe(true);
    expect(NEW_FILES.length).toBeGreaterThan(25);
  });

  it('names no App, in code, comments or tests', () => {
    const names = /\b(abacus|soroban|ghost ?writer|braille|photo ?run|bones sign)\b/i;
    const hits = NEW_FILES.filter((f) => {
      const text = f.endsWith('leanHub.test.ts') || f.endsWith('leanRoutes.test.ts') ? '' : readFileSync(f, 'utf8'); // the two route tests use the real manifests on purpose
      return names.test(text);
    }).map((f) => relative(root, f));
    expect(hits).toEqual([]);
  });

  it('imports nothing from apps/, server/ or power/', () => {
    const bad = /from\s+['"][^'"]*\/(apps|server|power)\//;
    const hits = NEW_FILES.filter((f) => /\.(ts|css)$/.test(f) && bad.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f));
    // The two route tests and the styleguide-free Hub test read the real manifests through discovery, not through an import of an App.
    expect(hits).toEqual([]);
  });

  it('keeps skeleton/ out of apps/, and no App reaches into the new modules', () => {
    const skeleton = walk(join(root, 'skeleton'), (p) => /\.(ts|css)$/.test(p) && !/\.test\.ts$/.test(p));
    expect(skeleton.filter((f) => /from\s+['"][^'"]*\/apps\//.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f))).toEqual([]);
    const apps = walk(join(root, 'apps'), (p) => /\.ts$/.test(p));
    const intoNew = /from\s+['"][^'"]*skeleton\/(ambient|stage\/(leanLayout|rect)|ui\/(scene|components\/(leanFrame|toolsTray|motionToggle)))/;
    expect(apps.filter((f) => intoNew.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f))).toEqual([]);
  });

  it('leaves the public API as it was: the new modules are not exported from skeleton/index.ts', () => {
    const index = read('skeleton/index.ts');
    for (const word of ['ambient', 'leanLayout', 'leanFrame', 'toolsTray', 'motionToggle', 'scene', 'stage/rect', 'LEAN_', 'AMBIENT_', 'BOARD_BEAM_GAP']) expect(index, word).not.toContain(word);
    // skeleton/publicApi.test.ts pins the exact list of runtime exports; it passes with the new modules in place.
    expect(existsSync(join(root, 'skeleton/publicApi.test.ts'))).toBe(true);
  });

  it('puts no credential, key or secret in any new or changed file', () => {
    const patterns = [/AKIA[0-9A-Z]{16}/, /aws_secret_access_key/i, /secret[_-]?access[_-]?key/i, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b(api[_-]?key|auth[_-]?token|password)\s*[:=]\s*['"][^'"]{6,}['"]/i, /\bBearer\s+[A-Za-z0-9._-]{20,}/];
    const files = [...NEW_FILES, join(root, 'brand.ts'), join(root, 'index.html'), join(root, 'tests/leanScreen.test.ts'), join(root, 'tests/brand.test.ts'), ...walk(join(root, '.kiro/specs/lean-ui'), () => true)];
    const hits = files.flatMap((f) => patterns.filter((p) => p.test(readFileSync(f, 'utf8'))).map((p) => `${relative(root, f)} ${String(p)}`));
    expect(hits).toEqual([]);
  });
});

describe('P18 and the plan: every property of design.md has its test', () => {
  const design = read('.kiro/specs/lean-ui/design.md');
  const rows = [...design.matchAll(/^\| (P\d+) \|.*$/gm)].map((m) => ({ id: m[1] as string, line: m[0] }));
  const everyTest = walk(root, (p) => /\.test\.ts$/.test(p) && !p.includes('node_modules'));
  const named = (base: string): boolean => everyTest.some((f) => f.endsWith(`/${base}`));

  it('lists P1 to P18', () => {
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 18 }, (_v, i) => `P${i + 1}`));
  });

  it('names a test file for every property, and each file exists', () => {
    for (const r of rows) {
      const files = [...r.line.matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.test\.ts)`/g)].map((m) => (m[1] as string).split('/').pop() as string);
      if (r.id === 'P18') continue; // "the whole suite"
      expect(files.length, r.id).toBeGreaterThan(0);
      for (const f of files) expect(named(f), `${r.id}: ${f}`).toBe(true);
    }
  });

  it('has 10 top-level tasks, as Req 10.1 asks (12 at most)', () => {
    const tasks = read('.kiro/specs/lean-ui/tasks.md').match(/^- \[[ x]\] \d+\. /gm) ?? [];
    expect(tasks.length).toBe(10);
    expect(tasks.length).toBeLessThanOrEqual(12);
  });
});

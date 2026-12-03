// lean-skeleton P76, P77 and P79 (Req 5.2, 5.3, 5.5, 5.7, 5.9): repository checks over the real tree. Packages are all used, hooks point at files
// that exist, the boundary script names no removed path, and every kept spec that mentions a removed part carries the historical note.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(join(root, dir))) return out;
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/** The folders and files lean-skeleton removed. */
const REMOVED_PATHS = ['server/', 'skeleton/tracker', 'skeleton/zones', 'skeleton/author', 'skeleton/recorder', 'skeleton/voice', 'skeleton/cutout', 'airGesture', 'transcript/pushToTalk', 'transcript/talkControl', 'recap/relayAdapter', 'power/', 'run-ts.mjs'];

describe('P76: every package is used, and there is no server script', () => {
  const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string> };
  const code = [...['skeleton', 'apps', 'src', 'tests', 'scripts'].flatMap((d) => walk(d)), 'vite.config.ts', 'vitest.config.ts', 'brand.ts']
    .filter((p) => /\.(ts|mts|mjs|js)$/.test(p) && existsSync(join(root, p)))
    .map(read)
    .join('\n');
  const tsconfig = JSON.parse(read('tsconfig.json')) as { compilerOptions?: { types?: string[] } };
  const scripts = Object.values(pkg.scripts ?? {}).join('\n');

  /** A package is used when a file imports it, or a tool it provides runs: a package script, a TypeScript `types` entry, or a Vitest test environment. */
  function used(name: string): boolean {
    const spec = new RegExp(`(?:from\\s*|import\\s*\\(\\s*|require\\s*\\(\\s*|import\\s+)['"]${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:/[^'"]*)?['"]`);
    if (spec.test(code)) return true;
    if (name.startsWith('@types/') && (tsconfig.compilerOptions?.types ?? []).includes(name.slice('@types/'.length))) return true;
    if (name === 'typescript' && /\btsc\b/.test(scripts)) return true;
    if ((name === 'vite' || name === 'vitest') && new RegExp(`\\b${name}\\b`).test(scripts)) return true;
    if (name === 'jsdom' && /@vitest-environment\s+jsdom/.test(code)) return true;
    return false;
  }

  it('P76: every dependency and dev dependency is used by at least one file or tool, and @mediapipe/tasks-vision stays', () => {
    const all = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    expect(all).toContain('@mediapipe/tasks-vision');
    expect(all.filter((n) => !used(n))).toEqual([]);
  });

  it('P76: package.json has no server, relay or postinstall script, and the build does not type-check a server', () => {
    const names = Object.keys(pkg.scripts ?? {});
    expect(names.filter((n) => /server|relay|postinstall/i.test(n))).toEqual([]);
    expect(scripts).not.toMatch(/server/);
  });
});

describe('P77: hooks and scripts point only at what exists', () => {
  const hooks = walk('.kiro/hooks').length > 0 ? readdirSync(join(root, '.kiro/hooks')).filter((f) => f.endsWith('.json')) : [];
  const commands = hooks.flatMap((f) => {
    const doc = JSON.parse(read(`.kiro/hooks/${f}`)) as { hooks?: { action?: { type?: string; command?: string } }[] };
    return (doc.hooks ?? []).filter((h) => h.action?.type === 'command' && typeof h.action.command === 'string').map((h) => ({ file: f, command: h.action!.command! }));
  });
  const pkgScripts = Object.keys((JSON.parse(read('package.json')) as { scripts?: Record<string, string> }).scripts ?? {});

  it('P77: there are command hooks to check', () => {
    expect(hooks.length).toBeGreaterThan(0);
    expect(commands.length).toBeGreaterThan(0);
  });

  it('P77: every file a hook command runs exists, and every npm script it runs is in package.json', () => {
    for (const { file, command } of commands) {
      for (const m of command.matchAll(/\b((?:scripts|skeleton|apps|src|tests)\/[\w./-]+\.(?:mjs|js|ts))\b/g)) expect(existsSync(join(root, m[1] as string)), `${file}: ${m[1]}`).toBe(true);
      for (const m of command.matchAll(/\bnpm run ([\w:-]+)/g)) expect(pkgScripts, `${file}: npm run ${m[1]}`).toContain(m[1]);
    }
  });

  it('P77: no hook command and no line of the boundary script names a removed path', () => {
    const script = read('scripts/check-boundaries.mjs');
    for (const p of REMOVED_PATHS) {
      expect(script, p).not.toContain(p);
      for (const { file, command } of commands) expect(command, `${file}: ${p}`).not.toContain(p);
    }
    expect(script).not.toMatch(/\bserver\b/);
  });
});

describe('P79: kept specs that mention a removed part carry the historical note', () => {
  const NOTE = '> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.';
  const OLD = /^> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026\./;
  const MENTION = /hand tracking|tracker|air mode|air pen|author mode|nova sonic|relay|push-to-talk|\bvoice\b/i;
  const specs = readdirSync(join(root, '.kiro/specs')).filter((n) => n !== 'lean-skeleton' && n !== 'true-skeleton' && statSync(join(root, '.kiro/specs', n)).isDirectory());

  /** The spec's requirements document: `requirements.md`, or `bugfix.md` for a bugfix spec. */
  const docOf = (n: string): string | null => ['requirements.md', 'bugfix.md'].map((f) => `.kiro/specs/${n}/${f}`).find((p) => existsSync(join(root, p))) ?? null;

  it('P79: camera-mirror-fix is gone, and no other spec is missing its requirements document', () => {
    expect(existsSync(join(root, '.kiro/specs/camera-mirror-fix'))).toBe(false);
    expect(specs.filter((n) => docOf(n) === null)).toEqual([]);
  });

  it('P79: each one that mentions a removed part has the exact note once, on the first non-empty line after the title or right after the 2 Dec 2026 note', () => {
    let checked = 0;
    for (const n of specs) {
      const p = docOf(n) as string;
      const text = read(p);
      const body = text.split(NOTE).join('');
      if (!MENTION.test(body)) {
        expect(text, p).not.toContain(NOTE);
        continue;
      }
      checked += 1;
      expect(text.split(NOTE).length - 1, p).toBe(1);
      const lines = text.split('\n').filter((l) => l.trim() !== '');
      expect(lines[0]?.startsWith('# '), p).toBe(true);
      const at = OLD.test(lines[1] ?? '') ? 2 : 1;
      expect(lines[at], p).toBe(NOTE);
    }
    expect(checked).toBeGreaterThanOrEqual(10);
  });
});

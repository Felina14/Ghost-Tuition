import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkFiles, importsOf, stripComments } from '../../../scripts/check-boundaries.mjs';

const repo = new URL('../../../', import.meta.url).pathname;
const isTest = (p: string): boolean => /\.test\.[cm]?[jt]sx?$/.test(p) || p.includes('/tests/');

function walk(dir: string, keep: (p: string) => boolean): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'dist') return [];
    return statSync(p).isDirectory() ? walk(p, keep) : keep(p) ? [p] : [];
  });
}
const rel = (p: string): string => relative(repo, p).split('\\').join('/');
const read = (p: string): { path: string; text: string } => ({ path: rel(p), text: readFileSync(p, 'utf8') });

interface File {
  readonly path: string;
  readonly text: string;
}

/**
 * The repository's own boundary check also reads this test file, so the forbidden names are never written out whole here:
 * they are joined from pieces, in the patterns and in the synthetic bad files.
 */
const j = (...parts: string[]): string => parts.join('');
const NAME = {
  mediapipe: j('@media', 'pipe'),
  userMedia: j('get', 'UserMedia'),
  devices: j('media', 'Devices'),
  audio: j('Audio', 'Context'),
  socket: j('Web', 'Socket'),
};

/** What an App's own code may not contain (A13). `Date` and `Math.random` are named here because judging must be deterministic (Req 4.5). */
const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ['mediapipe', new RegExp(NAME.mediapipe + '\\b')],
  ['userMedia', new RegExp(`\\b${NAME.userMedia}\\b`)],
  ['devices', new RegExp(`\\b${NAME.devices}\\b`)],
  ['audio', new RegExp(`\\b(?:webkit)?${NAME.audio}\\b`)],
  ['socket', new RegExp(`\\b${NAME.socket}\\b`)],
  ['server', /(?:^|[/'"`])server(?:\/|['"`])/],
  ['Date', /\bDate\b/],
  ['Math.random', /Math\s*\.\s*random\b/],
];

/**
 * Every import in an App file must be inside the App, a stylesheet of its own, or the Skeleton's public entry, from the App's top folder or one of its
 * sub-folders. Resolved as a path, so `../other-app/x` from the top folder is refused.
 */
function allowedImport(file: string, spec: string): boolean {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return false;
  const to = posix.normalize(posix.join(posix.dirname(file), spec)).replace(/\.ts$/, '');
  return to === 'skeleton/index' || to === 'skeleton' || to.startsWith('apps/abacus/');
}

/** The scan for App files: the repository's own boundary rules, the names above, and the import whitelist. */
function scanApp(files: readonly File[]): string[] {
  const out = checkFiles([...files], ['abacus']).map((v) => `${v.file}: ${v.rule}`);
  for (const f of files) {
    const code = stripComments(f.text);
    for (const [name, re] of FORBIDDEN) if (re.test(code)) out.push(`${f.path}: ${name}`);
    for (const { spec } of importsOf(code)) if (!allowedImport(f.path, spec)) out.push(`${f.path}: import ${spec}`);
  }
  return out;
}

describe('A13: the App stays inside the boundary (Req 1.9, 1.10, 4.5, 19.1, 20.14)', () => {
  const appFiles = walk(join(repo, 'apps/abacus'), (p) => /\.(ts|tsx|mts|js|mjs)$/.test(p) && !isTest(p)).map(read);

  it('finds the App\'s own code to scan', () => {
    const names = appFiles.map((f) => f.path.replace('apps/abacus/', ''));
    for (const n of ['index.ts', 'interpreter.ts', 'rules.ts', 'checker.ts', 'recap.ts', 'soroban.ts']) expect(names).toContain(n);
    expect(names.some((n) => n.startsWith('tests/'))).toBe(false);
  });

  it('has no forbidden import, device, socket, clock or random call in any App source file', () => {
    expect(scanApp(appFiles)).toEqual([]);
  });

  it('imports only from inside the App or from skeleton/index', () => {
    for (const f of appFiles) for (const { spec } of importsOf(stripComments(f.text))) expect(allowedImport(f.path, spec), `${f.path}: ${spec}`).toBe(true);
  });

  it('does not touch the Skeleton\'s internal registries or the relay: index.ts is the only file that registers', () => {
    const registering = appFiles.filter((f) => /\bregisterApp\s*\(/.test(stripComments(f.text))).map((f) => f.path);
    expect(registering).toEqual(['apps/abacus/index.ts']);
  });

  describe('the scan fires on synthetic bad files', () => {
    const q = "'";
    const bad: ReadonlyArray<readonly [string, string, string]> = [
      ['hand tracker import', j('import { HandLandmarker } from ', q, NAME.mediapipe, '/tasks-vision', q, ';'), 'mediapipe'],
      ['camera request', j('const s = await navigator.', NAME.devices, '.', NAME.userMedia, '({ video: true });'), 'userMedia'],
      ['device list', j('const d = navigator.', NAME.devices, ';'), 'devices'],
      ['audio context', j('const a = new ', NAME.audio, '();'), 'audio'],
      ['socket', j('const w = new ', NAME.socket, '(', q, 'wss://example.invalid', q, ');'), 'socket'],
      ['server import', j('import { relay } from ', q, '../../ser', 'ver/src/index', q, ';'), 'server'],
      ['Date', j('export const now = () => new Da', 'te().getTime();'), 'Date'],
      ['Math.random', j('export const r = () => Math.ran', 'dom();'), 'Math.random'],
      ['deep skeleton import', j('import { normalise } from ', q, '../../skele', 'ton/tracker/normalise', q, ';'), 'deep'],
      // abacus-solver S19 (Req 9.1): the modules this spec added or changed are internal too; only skeleton/index is public.
      ['deep shell import', j('import { getAppRegistration } from ', q, '../../skele', 'ton/shell/appRegistry', q, ';'), 'deep'],
      ['deep free-practice import', j('import { freeStep } from ', q, '../../skele', 'ton/freePractice/model', q, ';'), 'deep'],
      ['deep sources import', j('import { sourcesText } from ', q, '../../skele', 'ton/shell/sources', q, ';'), 'deep'],
      ['deep board import', j('import { mistakeColumnFor } from ', q, '../../skele', 'ton/board/render', q, ';'), 'deep'],
      ['another app', j('import { x } from ', q, '../sign/checker', q, ';'), 'import ../sign/checker'],
    ];
    for (const [name, code, expected] of bad) {
      it(`flags ${name}`, () => {
        const hits = scanApp([{ path: 'apps/abacus/bad.ts', text: code }]);
        expect(hits.length, hits.join('; ')).toBeGreaterThan(0);
        expect(hits.join(' ')).toContain(expected);
      });
    }

    it('flags a bad file whatever else is in it, and does not flag the same words in comments or a clean file', () => {
      fc.assert(
        fc.property(fc.constantFrom(...bad), fc.string({ maxLength: 40 }).filter((s) => !s.includes('*/') && !s.includes('/*') && !s.includes('//') && !/\n/.test(s)), ([, code], filler) => {
          expect(scanApp([{ path: 'apps/abacus/bad.ts', text: `const filler = ${JSON.stringify(filler)};\n${code}\n` }]).length).toBeGreaterThan(0);
        }),
      );
      const clean = j('// ', NAME.socket, ', ', NAME.userMedia, ', Date and Math.random are named here only in a comment.\n/* ', NAME.audio, ' ', NAME.mediapipe, " */\nimport { registerApp } from '../../skeleton/index';\nimport { x } from './x';\nexport const y = registerApp;\n");
      expect(scanApp([{ path: 'apps/abacus/ok.ts', text: clean }])).toEqual([]);
    });
  });
});

describe('A13 and A31: the Skeleton names no App (Req 1.10, 19.6, 22.9)', () => {
  const skeletonFiles = [...walk(join(repo, 'skeleton'), (p) => /\.(ts|css|json|mjs)$/.test(p) && !isTest(p)), ...walk(join(repo, 'src'), (p) => /\.(ts|css)$/.test(p) && !isTest(p))].map(read);

  it('has no "abacus" or "soroban" anywhere in the Skeleton or the host entry, comments included', () => {
    expect(skeletonFiles.length).toBeGreaterThan(50);
    const hits = skeletonFiles.filter((f) => /abacus|soroban/i.test(f.text)).map((f) => f.path);
    expect(hits).toEqual([]);
  });

  it('would find the names in a file that has them', () => {
    for (const text of ['export const a = "Abacus";', '// the soroban board', "const id = 'abacus';"]) expect(/abacus|soroban/i.test(text)).toBe(true);
  });

  it('keeps the Skeleton from importing the App', () => {
    const hits = skeletonFiles.filter((f) => importsOf(stripComments(f.text)).some((i) => /apps\/abacus/.test(i.spec) && f.path !== 'skeleton/shell/discovery.ts')).map((f) => f.path);
    expect(hits).toEqual([]);
  });
});

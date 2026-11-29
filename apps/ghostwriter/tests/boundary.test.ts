import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkFiles, importsOf, stripComments } from '../../../scripts/check-boundaries.mjs';

// P18: the App stays inside the boundary, and the Skeleton names neither the App nor its lesson (app-ghostwriter task 10.4; Req 1.10, 1.11, 16.1, 16.5, 18.16).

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

/** What an App's own code may not contain. `Date` and `Math.random` are named here because judging must be deterministic (Req 4.1). */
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

/** Every import in an App file must be inside the App or the Skeleton's public entry. */
const ALLOWED_IMPORT = /^(?:\.\/[\w./-]+|\.\.\/\.\.\/skeleton(?:\/index)?|\.\.\/\.\.\/skeleton\/index\.ts)$/;

/** The scan for App files: the repository's own boundary rules, the names above, and the import whitelist. */
function scanApp(files: readonly File[]): string[] {
  const out = checkFiles([...files], ['ghostwriter']).map((v) => `${v.file}: ${v.rule}`);
  for (const f of files) {
    const code = stripComments(f.text);
    for (const [name, re] of FORBIDDEN) if (re.test(code)) out.push(`${f.path}: ${name}`);
    for (const { spec } of importsOf(code)) if (!ALLOWED_IMPORT.test(spec)) out.push(`${f.path}: import ${spec}`);
  }
  return out;
}

describe('P18: the App stays inside the boundary (Req 1.10, 16.1, 16.5, 18.16)', () => {
  const appFiles = walk(join(repo, 'apps/ghostwriter'), (p) => /\.(ts|tsx|mts|js|mjs)$/.test(p) && !isTest(p)).map(read);

  it('finds the App\'s own code to scan, and none of its tests', () => {
    const names = appFiles.map((f) => f.path.replace('apps/ghostwriter/', ''));
    for (const n of ['index.ts', 'checker.ts', 'say.ts', 'templates.ts', 'target.ts', 'hints.ts', 'recap.ts', 'constants.ts', 'types.ts']) expect(names).toContain(n);
    expect(names.some((n) => n.startsWith('tests/'))).toBe(false);
  });

  it('has no forbidden import, device, socket, clock or random call in any App source file', () => {
    expect(scanApp(appFiles)).toEqual([]);
  });

  it('imports only from inside the App or from skeleton/index, never a deep Skeleton path', () => {
    for (const f of appFiles) for (const { spec } of importsOf(stripComments(f.text))) expect(spec, `${f.path}: ${spec}`).toMatch(ALLOWED_IMPORT);
    for (const f of appFiles) expect(stripComments(f.text), f.path).not.toMatch(/skeleton\/(?!index)[\w-]+\//);
  });

  it('has no pointer, canvas, audio or timer of its own: it draws nothing and reads no device', () => {
    for (const f of appFiles) {
      expect(stripComments(f.text), f.path).not.toMatch(/\b(?:addEventListener|getContext|requestAnimationFrame|setTimeout|setInterval|document|window|navigator|localStorage|sessionStorage|fetch)\b/);
    }
  });

  it('registers once, in index.ts, and judges without an Interpreter', () => {
    const registering = appFiles.filter((f) => /\bregisterApp\s*\(/.test(stripComments(f.text))).map((f) => f.path);
    expect(registering).toEqual(['apps/ghostwriter/index.ts']);
    expect((stripComments(appFiles.find((f) => f.path === 'apps/ghostwriter/index.ts')?.text ?? '').match(/\bregisterApp\s*\(/g) ?? []).length).toBe(1);
    expect(stripComments(appFiles.find((f) => f.path === 'apps/ghostwriter/index.ts')?.text ?? '')).not.toMatch(/\binterpreter\b|\bonAppEvent\b/);
  });

  it('keeps the matching code pure: no clock, random or network in templates, target, checker, say, hints or recap', () => {
    for (const f of appFiles.filter((x) => /\/(?:templates|target|checker|say|hints|recap)\.ts$/.test(x.path))) {
      expect(stripComments(f.text), f.path).not.toMatch(/\bDate\b|Math\s*\.\s*random|performance\s*\.\s*now|\bfetch\b|\bXMLHttpRequest\b/);
    }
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
      ['deep skeleton import', j('import { normalise } from ', q, '../../skele', 'ton/strokes/normalise', q, ';'), 'deep'],
      ['another app', j('import { x } from ', q, '../abacus/checker', q, ';'), 'import ../abacus/checker'],
    ];
    for (const [name, code, expected] of bad) {
      it(`flags ${name}`, () => {
        const hits = scanApp([{ path: 'apps/ghostwriter/bad.ts', text: code }]);
        expect(hits.length, hits.join('; ')).toBeGreaterThan(0);
        expect(hits.join(' ')).toContain(expected);
      });
    }

    it('flags a bad file whatever else is in it, and does not flag the same words in comments or a clean file', () => {
      fc.assert(
        fc.property(fc.constantFrom(...bad), fc.string({ maxLength: 40 }).filter((s) => !s.includes('*/') && !s.includes('/*') && !s.includes('//') && !/\n/.test(s)), ([, code], filler) => {
          expect(scanApp([{ path: 'apps/ghostwriter/bad.ts', text: `const filler = ${JSON.stringify(filler)};\n${code}\n` }]).length).toBeGreaterThan(0);
        }),
      );
      const clean = j('// ', NAME.socket, ', ', NAME.userMedia, ', Date and Math.random are named here only in a comment.\n/* ', NAME.audio, ' ', NAME.mediapipe, " */\nimport { registerApp } from '../../skeleton/index';\nimport { x } from './x';\nexport const y = registerApp;\n");
      expect(scanApp([{ path: 'apps/ghostwriter/ok.ts', text: clean }])).toEqual([]);
    });
  });
});

describe('P18: the Skeleton names no writing App and none of its words (Req 1.11)', () => {
  const skeletonFiles = [...walk(join(repo, 'skeleton'), (p) => /\.(ts|css|json|mjs)$/.test(p) && !isTest(p)), ...walk(join(repo, 'src'), (p) => /\.(ts|css)$/.test(p) && !isTest(p))].map(read);
  const NAMES = /ghost\s*-?writer|ghostwriter|\bamma\b|\bappa\b/i;

  it('has none of the App\'s name or its lesson words anywhere in the Skeleton or the host entry, comments included', () => {
    expect(skeletonFiles.length).toBeGreaterThan(50);
    expect(skeletonFiles.filter((f) => NAMES.test(f.text)).map((f) => f.path)).toEqual([]);
  });

  it('would find the names in a file that has them', () => {
    for (const text of ['export const a = "Ghost Writer";', '// the ghostwriter app', "const id = 'amma';", "const w = 'appa';"]) expect(NAMES.test(text)).toBe(true);
    expect(NAMES.test('const w = "gamma and apparatus";')).toBe(false);
  });

  it('keeps the Skeleton from importing the App', () => {
    const hits = skeletonFiles.filter((f) => importsOf(stripComments(f.text)).some((i) => /apps\/ghostwriter/.test(i.spec) && f.path !== 'skeleton/shell/discovery.ts')).map((f) => f.path);
    expect(hits).toEqual([]);
    const flagged = checkFiles([{ path: 'skeleton/x.ts', text: "import { a } from '../apps/ghostwriter/index';\n" }], ['ghostwriter']);
    expect(flagged.length).toBeGreaterThan(0);
  });
});

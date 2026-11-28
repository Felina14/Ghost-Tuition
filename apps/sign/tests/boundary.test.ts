import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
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

/** The repository's own boundary check also reads this test file, so the forbidden names are never written out whole here: they are joined from pieces. */
const j = (...parts: string[]): string => parts.join('');
const NAME = { mediapipe: j('@media', 'pipe'), userMedia: j('get', 'UserMedia'), devices: j('media', 'Devices'), audio: j('Audio', 'Context'), socket: j('Web', 'Socket') };

/** What an App's own code may not contain (P29). `Date` and `Math.random` are named because judging must be deterministic (Req 7.3). */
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

/** Every import in an App file is inside the App or the Skeleton's public entry. */
const ALLOWED_IMPORT = /^(?:\.\/[\w./-]+|\.\.\/\.\.\/skeleton(?:\/index)?|\.\.\/\.\.\/skeleton\/index\.ts)$/;

function scanApp(files: readonly File[]): string[] {
  const out = checkFiles([...files], ['sign']).map((v) => `${v.file}: ${v.rule}`);
  for (const f of files) {
    const code = stripComments(f.text);
    for (const [name, re] of FORBIDDEN) if (re.test(code)) out.push(`${f.path}: ${name}`);
    for (const { spec } of importsOf(code)) if (!ALLOWED_IMPORT.test(spec)) out.push(`${f.path}: import ${spec}`);
  }
  return out;
}

describe('P29: the App stays inside the boundary (Req 1.9, 1.10, 15.3, 20.4)', () => {
  const appFiles = walk(join(repo, 'apps/sign'), (p) => /\.(ts|tsx|mts|js|mjs)$/.test(p) && !isTest(p)).map(read);

  it("finds the App's own code to scan", () => {
    const names = appFiles.map((f) => f.path.replace('apps/sign/', ''));
    for (const n of ['index.ts', 'checker.ts', 'answer.ts', 'recap.ts', 'target.ts', 'features.ts', 'releaseCheck.ts', 'confusion.ts']) expect(names).toContain(n);
    expect(names.some((n) => n.startsWith('tests/'))).toBe(false);
  });

  it('has no forbidden import, device, socket, clock or random call in any App source file', () => {
    expect(scanApp(appFiles)).toEqual([]);
  });

  it('imports only from inside the App or from skeleton/index', () => {
    for (const f of appFiles) for (const { spec } of importsOf(stripComments(f.text))) expect(spec, `${f.path}: ${spec}`).toMatch(ALLOWED_IMPORT);
  });

  it('registers in index.ts only, and registers once', () => {
    const registering = appFiles.filter((f) => /\bregisterApp\s*\(/.test(stripComments(f.text))).map((f) => f.path);
    expect(registering).toEqual(['apps/sign/index.ts']);
    expect((stripComments(appFiles.find((f) => f.path === 'apps/sign/index.ts')?.text ?? '').match(/\bregisterApp\s*\(/g) ?? []).length).toBe(1);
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
      ['another app', j('import { x } from ', q, '../abacus/checker', q, ';'), 'import ../abacus/checker'],
    ];
    for (const [name, code, expected] of bad) {
      it(`flags ${name}`, () => {
        const hits = scanApp([{ path: 'apps/sign/bad.ts', text: code }]);
        expect(hits.length, hits.join('; ')).toBeGreaterThan(0);
        expect(hits.join(' ')).toContain(expected);
      });
    }

    it('flags a bad file whatever else is in it, and does not flag the same words in comments or a clean file', () => {
      fc.assert(
        fc.property(fc.constantFrom(...bad), fc.string({ maxLength: 40 }).filter((s) => !s.includes('*/') && !s.includes('/*') && !s.includes('//') && !/\n/.test(s)), ([, code], filler) => {
          expect(scanApp([{ path: 'apps/sign/bad.ts', text: `const filler = ${JSON.stringify(filler)};\n${code}\n` }]).length).toBeGreaterThan(0);
        }),
      );
      const clean = j('// ', NAME.socket, ', ', NAME.userMedia, ', Date and Math.random are named here only in a comment.\n/* ', NAME.audio, ' ', NAME.mediapipe, " */\nimport { registerApp } from '../../skeleton/index';\nimport { x } from './x';\nimport lesson from './lesson.json';\nexport const y = registerApp;\n");
      expect(scanApp([{ path: 'apps/sign/ok.ts', text: clean }])).toEqual([]);
    });
  });
});

describe('P29: the Skeleton names no sign (Req 1.10, 15.3)', () => {
  const skeletonFiles = [...walk(join(repo, 'skeleton'), (p) => /\.(ts|css|json|mjs)$/.test(p) && !isTest(p)), ...walk(join(repo, 'src'), (p) => /\.(ts|css)$/.test(p) && !isTest(p))].map(read);
  const IDS = ['hello', 'thank-you', 'please', 'yes', 'no', 'eat', 'drink', 'more', 'help', 'sorry', 'friend', 'good'];
  /** A name in code: the app, the language, the feature word, or one of the 12 ids written as a string. (`type: 'hello'` is the voice protocol's greeting, not a sign.) */
  const names = (code: string): string[] => [
    ...(/\b(?:ASL|Bones Sign|American Sign Language|handshape)\b/.test(code) ? ['name'] : []),
    ...IDS.filter((id) => new RegExp(`(?<!type: )(['"\`])${id}\\1`).test(code)),
  ];

  it('has no sign name, no "Bones Sign" and no sign id as a string in the code of the Skeleton or the host entry (comments left out)', () => {
    expect(skeletonFiles.length).toBeGreaterThan(50);
    const hits = skeletonFiles.flatMap((f) => names(stripComments(f.text)).map((n) => `${f.path}: ${n}`));
    expect(hits).toEqual([]);
  });

  it('has no mention of the app by its id in a file that is not a test', () => {
    expect(skeletonFiles.filter((f) => /apps\/sign\b/.test(stripComments(f.text))).map((f) => f.path)).toEqual([]);
  });

  it('the scan fires on a name, an id and a hand-shape word in code, and leaves comments and the voice greeting alone', () => {
    expect(names('const a = "ASL";')).toEqual(['name']);
    expect(names("const b = 'thank-you';")).toEqual(['thank-you']);
    expect(names('const c = handshape;')).toEqual(['name']);
    expect(names("// 'hello' and ASL in a comment\n".replace(/\/\/.*/g, ''))).toEqual([]);
    expect(names("{ type: 'hello'; clientId: string }")).toEqual([]);
    expect(names("const d = 'hello';")).toEqual(['hello']);
  });

  it('keeps the Skeleton from importing the App', () => {
    expect(skeletonFiles.filter((f) => importsOf(stripComments(f.text)).some((i) => /apps\/sign/.test(i.spec))).map((f) => f.path)).toEqual([]);
  });
});

describe('P29: the scripts make no network call (Req 15.3)', () => {
  const scripts = readdirSync(join(repo, 'scripts')).filter((n) => /^(?:sign-.*\.ts|run-ts\.mjs)$/.test(n) && !/\.test\./.test(n));
  const NET = new RegExp(`\\b(?:fetch|XMLHttpRequest|sendBeacon|EventSource|https?|net|dgram|tls|child_process|${NAME.socket})\\b`);

  it('finds the sign scripts', () => {
    expect(scripts).toEqual(expect.arrayContaining(['sign-confusion.ts', 'sign-files.ts', 'sign-release-check.ts', 'run-ts.mjs']));
  });

  it('names no network, socket or process-spawning API in them (the runner may only load code through Vite)', () => {
    for (const n of scripts) {
      const code = stripComments(readFileSync(join(repo, 'scripts', n), 'utf8')).replace(/from 'vite'/g, '').replace(/'node:(?:fs|path|url)'/g, '');
      expect(NET.test(code), n).toBe(false);
    }
  });

  it('the scan fires on synthetic bad scripts', () => {
    // (Joined from pieces, so that the repository's checks on test files do not read these lines as real calls.)
    const bad = [j('await fet', 'ch("https://example.invalid");'), j('const w = new ', NAME.socket, '("wss://x");'), j("import { request } from 'node:", "https';"), j("import { spawn } from 'node:child", "_process';")];
    for (const code of bad) expect(NET.test(stripComments(code)), code).toBe(true);
  });
});

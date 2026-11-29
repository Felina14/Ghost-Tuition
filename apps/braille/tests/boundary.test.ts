import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFiles, stripComments } from '../../../scripts/check-boundaries.mjs';

// P18: the App stays inside the boundary, and the Skeleton names neither the App nor its letters (app-braille task 11.4; Req 1.10, 1.11, 15.1, 15.4, 16.1 to 16.3, 19.19).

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
 * The repository's own boundary check also reads this test file, so the forbidden names are never written out whole here: they are joined from pieces, in the
 * patterns and in the synthetic bad files.
 */
const j = (...parts: string[]): string => parts.join('');
const NAME = {
  userMedia: j('get', 'UserMedia'),
  audio: j('Audio', 'Context'),
  socket: j('Web', 'Socket'),
  mediapipe: j('@media', 'pipe'),
};

/** What an App's own code may not contain beyond the repository rules. `Date` and `Math.random` are named because judging must be deterministic (Req 3.12). */
const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ['clock', /\bDate\b/],
  ['random', /Math\s*\.\s*random\b/],
  ['event listener', new RegExp(j('add', 'EventListener', '\\b'))],
  ['fetch', /\bfetch\s*\(/],
  ['storage', new RegExp(j('\\b(?:local', 'Storage|session', 'Storage|indexed', 'DB)\\b'))],
  ['timer', /\bset(?:Timeout|Interval)\b/],
  ['any', /:\s*any\b|<any>|\bas any\b/],
];

/** Every import in an App file must be inside the App or the Skeleton's public entry. */
const ALLOWED_IMPORT = /^(?:\.\/[\w./-]+|\.\.\/\.\.\/skeleton(?:\/index)?|\.\.\/\.\.\/skeleton\/index\.ts)$/;

/** The scan for App files: the repository's own boundary rules, the names above, and the import whitelist. */
function scanApp(files: readonly File[]): string[] {
  const out = checkFiles([...files], ['braille']).map((v) => `${v.file}: ${v.rule}`);
  for (const f of files) {
    const code = stripComments(f.text);
    for (const [name, re] of FORBIDDEN) if (re.test(code)) out.push(`${f.path}: ${name}`);
    for (const m of code.matchAll(/\bfrom\s+(['"])(.*?)\1/g)) if (!ALLOWED_IMPORT.test(m[2] as string)) out.push(`${f.path}: import ${m[2]}`);
  }
  return out;
}

/** What names this App or its code in a Skeleton file. */
function scanSkeleton(text: string): string[] {
  const code = stripComments(text);
  return [/braille/i, /perkins/i, /chord/i].filter((re) => re.test(code)).map((re) => re.source);
}

const appFiles = walk(join(repo, 'apps/braille'), (p) => !isTest(p) && /\.(?:ts|css|json|md)$/.test(p)).map(read);
const appSources = appFiles.filter((f) => f.path.endsWith('.ts'));

describe('P18: the App stays inside the boundary (Req 1.10, 15.1, 15.4, 16.1 to 16.3, 19.19)', () => {
  it('is made of the files of an App', () => {
    const paths = appFiles.map((f) => f.path);
    for (const f of ['lesson.json', 'interpreter.ts', 'checker.ts', 'patterns.ts', 'wording.ts', 'recap.ts', 'constants.ts', 'theme.css', 'index.ts']) expect(paths, f).toContain(`apps/braille/${f}`);
    expect(appSources.length).toBeGreaterThanOrEqual(7);
  });

  it('uses no camera, MediaPipe, audio, relay, pointer, canvas, event listener, clock, random number, network or storage in any App module', () => {
    expect(scanApp(appSources)).toEqual([]);
  });

  it('imports only its own files and the Skeleton\'s public entry', () => {
    for (const f of appSources) for (const m of f.text.matchAll(/\bfrom\s+'([^']+)'/g)) expect(m[1], f.path).toMatch(ALLOWED_IMPORT);
  });

  it('scans its tests for the same rules the repository applies to every App file, so no test needs a device or the network', () => {
    const tests = walk(join(repo, 'apps/braille'), (p) => isTest(p)).map(read);
    expect(tests.length).toBeGreaterThanOrEqual(8);
    const found = checkFiles(tests.filter((f) => f.path.endsWith('.ts')), ['braille']).filter((v) => !/^app-skeleton-deep-import$/.test(v.rule));
    expect(found).toEqual([]);
  });

  it('has no secret or credential in any App file', () => {
    const secret = new RegExp([j('AK', 'IA[0-9A-Z]{16}'), j('aws_', 'secret', '_access_key'), j('-----BEGIN [A-Z ]*', 'PRIVATE KEY-----')].join('|'), 'i');
    for (const f of appFiles) expect(f.text, f.path).not.toMatch(secret);
  });

  it('adds no AWS resource, server code or IAM file', () => {
    expect(walk(join(repo, 'apps/braille'), () => true).map(rel).filter((p) => /\/(?:server|iam)\/|\.ya?ml$|cdk|terraform/i.test(p))).toEqual([]);
  });

  it('is not named in non-test Skeleton code: no App name, no Braille or Perkins term, no chord-specific table', () => {
    const skeleton = walk(join(repo, 'skeleton'), (p) => !isTest(p) && /\.(?:ts|css)$/.test(p));
    expect(skeleton.length).toBeGreaterThan(100);
    for (const p of skeleton) expect(scanSkeleton(readFileSync(p, 'utf8')), rel(p)).toEqual([]);
  });

  it('is covered by the build\'s own boundary check, which finds no violation anywhere in the repository', () => {
    const files: File[] = [];
    for (const dir of ['apps', 'skeleton', 'src', 'server/src']) files.push(...walk(join(repo, dir), (p) => /\.(?:ts|tsx|js|mjs)$/.test(p)).map(read));
    const ids = ['abacus', 'sign', 'ghostwriter', 'braille'];
    expect(checkFiles(files, ids).map((v) => `${v.file}:${v.line}: ${v.rule}`)).toEqual([]);
  });
});

describe('the scans fire on bad code', () => {
  const app = (name: string, text: string): File => ({ path: `apps/braille/${name}.ts`, text });
  const bad: readonly (readonly [string, string, string])[] = [
    ['MediaPipe', `import { FilesetResolver } from '${NAME.mediapipe}/tasks-vision';`, 'app-mediapipe'],
    ['the camera', `navigator.${j('media', 'Devices')}.${NAME.userMedia}({ video: true });`, NAME.userMedia],
    ['audio', `const c = new ${NAME.audio}();`, 'app-audio'],
    ['a socket', `new ${NAME.socket}('wss://x');`, 'app-websocket'],
    ['the server', `import { x } from '../../${j('ser', 'ver')}/src/relay';`, 'app-server-import'],
    ['a deep Skeleton import', `import { normalise } from '../../skeleton/tracker/normalise';`, 'app-skeleton-deep-import'],
    ['a key listener', `document.${j('add', 'EventListener')}('keydown', f);`, 'event listener'],
    ['a clock', `const t = ${j('Da', 'te')}.now();`, 'clock'],
    ['a random number', `const r = ${j('Ma', 'th.random')}();`, 'random'],
    ['storage', `${j('local', 'Storage')}.setItem('a', 'b');`, 'storage'],
    ['a canvas', `canvas.${j('get', 'Context')}('2d');`, 'app-canvas-context'],
    ['an import from another folder', `import { x } from '../elsewhere';`, 'import ../elsewhere'],
  ];
  it.each(bad)('finds %s in an App file', (_name, code, rule) => {
    expect(scanApp([app('x', code)]).some((r) => r.includes(rule)), rule).toBe(true);
  });
  it('does not mind the same words in a comment, and accepts the public entry and the App\'s own files', () => {
    const ok = `// no ${j('Da', 'te')} and no ${j('Ma', 'th.random')} here\nimport { registerApp } from '../../skeleton/index';\nimport { x } from './checker';`;
    expect(scanApp([app('x', ok)])).toEqual([]);
  });
  it('finds the App\'s names in a Skeleton file, and not in a comment', () => {
    expect(scanSkeleton(`const x = 'Air ${j('Brai', 'lle')}';`)).toContain('braille');
    expect(scanSkeleton(`// the ${j('Perk', 'ins')} layout`)).toEqual([]);
    expect(scanSkeleton(`const ${j('perk', 'ins')} = 1;`)).toContain('perkins');
    expect(scanSkeleton(`function ${j('ch', 'ord')}Of() {}`)).toContain('chord');
  });
});

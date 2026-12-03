// Final checks for Phantom Abacus (app-abacus tasks 18.1, 18.2, 18.7). Static checks over the repository: they read files and run the
// boundary scan. They need no camera, microphone, network or AWS call. Judging by eye and real devices stay with the human tasks.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkRepo, stripComments } from '../scripts/check-boundaries.mjs';

const root = new URL('..', import.meta.url).pathname;
const SELF = 'tests/abacus-final.test.ts';
const rel = (p: string): string => relative(root, p).split('\\').join('/');

function walk(dir: string, keep: (p: string) => boolean): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'dist' || n === '.git') return [];
    return statSync(p).isDirectory() ? walk(p, keep) : keep(p) ? [p] : [];
  });
}
const read = (p: string): string => readFileSync(p, 'utf8');
const testFiles = [...walk(join(root, 'apps'), (p) => p.endsWith('.test.ts')), ...walk(join(root, 'skeleton'), (p) => p.endsWith('.test.ts')), ...walk(join(root, 'tests'), (p) => p.endsWith('.test.ts')), ...walk(join(root, 'scripts'), (p) => p.endsWith('.test.ts'))];
const designText = read(join(root, '.kiro/specs/app-abacus/design.md'));

describe('18.1: the properties A1 to A31 are all present and mapped (Req 20.1 to 20.19)', () => {
  const rows = [...designText.matchAll(/^\| (A\d+)\b[^|]*\|(.*)\|\s*$/gm)].map((m) => ({ id: m[1] as string, cells: (m[2] as string).split('|').map((c) => c.trim()) }));

  it('lists A1 to A31 once each in the design, each with the requirements it covers', () => {
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 31 }, (_, i) => `A${i + 1}`));
    for (const r of rows) {
      const requirements = r.cells[r.cells.length - 1] ?? '';
      expect(requirements, r.id).toMatch(/\d/);
      expect(r.cells[0], r.id).toMatch(/\S/);
    }
  });

  /** A4 (tracking loss) and A17 (finger decision) were Air mode properties. lean-skeleton task 3.1 removed Air mode, its frames and their tests. */
  const RETIRED: ReadonlySet<string> = new Set(['A4', 'A17']);
  it('has a test titled with each of A1 to A31, except the retired Air mode ones', () => {
    const titles = testFiles.flatMap((f) => [...read(f).matchAll(/(?:describe|it)(?:\.\w+)?\(\s*(['"`])(.*?)\1/g)].map((m) => m[2] as string));
    const missing = Array.from({ length: 31 }, (_, i) => `A${i + 1}`).filter((id) => !RETIRED.has(id)).filter((id) => !titles.some((t) => new RegExp(`\\b${id}\\b`).test(t)));
    expect(missing).toEqual([]);
  });

  it('runs every property at least 100 times: the setup sets 100 and no test lowers it', () => {
    expect(read(join(root, 'tests/setup.ts'))).toMatch(/numRuns:\s*100\b/);
    for (const f of testFiles) {
      for (const m of read(f).matchAll(/numRuns\s*:\s*(\d+)/g)) expect(Number(m[1]), rel(f)).toBeGreaterThanOrEqual(100);
    }
    // The abacus properties use fast-check at all, in the files that hold them.
    const abacus = testFiles.filter((f) => rel(f).startsWith('apps/abacus/tests/'));
    expect(abacus.filter((f) => /fc\.assert\(/.test(read(f))).length).toBeGreaterThanOrEqual(8);
  });

  it('keeps the tests that wait on a Skeleton addition as visible todo, naming it', () => {
    const todos = testFiles.flatMap((f) => [...read(f).matchAll(/it\.todo\(\s*(['"`])(.*?)\1/g)].map((m) => m[2] as string));
    expect(todos.some((t) => /\bS4\b/.test(t))).toBe(true);
    expect(todos.some((t) => /\bS5\b/.test(t))).toBe(false); // S5 (`demo` with no recording) is built: first-run-fixes task 3 removed its todo
    expect(todos.some((t) => /\bS8\b/.test(t))).toBe(true);
  });

  it('needs no camera, microphone, network or AWS call in the abacus tests', () => {
    // This file holds the patterns it searches for, so it is left out of its own search.
    const own = testFiles.filter((f) => /apps\/abacus\/|tests\/abacus-/.test(rel(f)) && rel(f) !== SELF);
    expect(own.length).toBeGreaterThanOrEqual(14);
    for (const f of own) {
      const code = stripComments(read(f));
      expect(code, rel(f)).not.toMatch(/\bnew\s+(?:WebSocket|XMLHttpRequest)\b|\bfetch\s*\(|\bgetUserMedia\s*\(|\bnew\s+(?:webkit)?AudioContext\b|BedrockRuntimeClient|@aws-sdk/);
    }
  });
});

describe('18.2: no secret, credential or AWS resource in what this spec added (Req 19.5)', () => {
  const added = [
    ...walk(join(root, 'apps/abacus'), () => true),
    ...walk(join(root, 'skeleton/practice'), () => true),
    // Added by tasks 15 to 17: the counter board and the prompt tokens (lean-skeleton 3.4 removed the zone guide).
    ...['skeleton/board', 'skeleton/prompt'].flatMap((d) => walk(join(root, d), () => true)),
    ...walk(join(root, '.kiro/specs/app-abacus'), () => true),
    ...walk(join(root, 'tests'), (p) => /abacus/.test(p)),
  ].filter((p) => rel(p) !== SELF); // this file holds the patterns it searches for

  it('has files to look at', () => {
    expect(added.length).toBeGreaterThan(30);
  });

  it('holds no key, token, password or private key', () => {
    const secret = /AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|aws_secret_access_key|secretAccessKey|aws_session_token|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i;
    for (const f of added) expect(read(f), rel(f)).not.toMatch(secret);
  });

  it('holds no AWS service code, ARN or endpoint, and no infrastructure or deploy file', () => {
    for (const f of added.filter((p) => /\.(ts|css|json|mjs)$/.test(p) && !rel(p).startsWith('.kiro/'))) {
      expect(stripComments(read(f)), rel(f)).not.toMatch(/@aws-sdk|arn:aws|amazonaws\.com|\bAWS_[A-Z]|bedrock/i);
    }
    const infra = /(?:^|\/)(?:Dockerfile|cdk\.json|template\.ya?ml|serverless\.ya?ml|buildspec\.ya?ml|appspec\.ya?ml|main\.tf|samconfig\.toml|amplify\.ya?ml|apprunner\.ya?ml)$|\.tf$|\.cfn\.|cloudformation/i;
    expect(added.filter((p) => infra.test(rel(p))).map(rel)).toEqual([]);
  });

  it('has no deploy, publish or AWS command in package scripts', () => {
    const scripts = (JSON.parse(read(join(root, 'package.json'))) as { scripts: Record<string, string> }).scripts;
    for (const [name, cmd] of Object.entries(scripts)) expect(`${name}: ${cmd}`, name).not.toMatch(/\baws\b|\bcdk\b|\bsam\b|\bterraform\b|\bdeploy\b|\bpublish\b|amplify|apprunner/i);
  });

  it('puts the practice log in memory only: no storage, network or socket, and the download is a Blob', () => {
    for (const f of walk(join(root, 'skeleton/practice'), (p) => p.endsWith('.ts') && !p.endsWith('.test.ts'))) {
      expect(stripComments(read(f)), rel(f)).not.toMatch(/\b(?:localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|WebSocket|sendBeacon)\b|document\.cookie/);
    }
  });
});

describe('18.7: the five generic features name no App (Req 19.6, 22.9)', () => {
  it('passes the repository boundary check', () => {
    expect(checkRepo(root)).toEqual([]);
  });

  it('has no "abacus" or "soroban" in skeleton/practice or in the featured-app code, comments included', () => {
    const files = [
      ...walk(join(root, 'skeleton/practice'), (p) => /\.(ts|css)$/.test(p) && !p.endsWith('.test.ts')),
      ...['skeleton/shell/registry.ts', 'skeleton/shell/home.ts', 'skeleton/shell/discovery.ts', 'skeleton/shell/lessonScreen.ts', 'skeleton/session/controller.ts', 'skeleton/manifest/parse.ts', 'skeleton/manifest/print.ts', 'skeleton/types/lesson.ts', 'skeleton/index.ts', 'skeleton/constants.ts', 'skeleton/ui/components.css'].map((p) => join(root, p)),
    ];
    expect(files.length).toBeGreaterThan(15);
    for (const f of files) expect(read(f), rel(f)).not.toMatch(/abacus|soroban/i);
  });

  it('has no "abacus" or "soroban" anywhere in the Skeleton or the host entry outside tests', () => {
    const files = [...walk(join(root, 'skeleton'), (p) => /\.(ts|css|json|mjs)$/.test(p) && !/\.test\.ts$/.test(p)), ...walk(join(root, 'src'), (p) => /\.(ts|css)$/.test(p))];
    expect(files.filter((f) => /abacus|soroban/i.test(read(f))).map(rel)).toEqual([]);
  });

  it('has no "rod" or "bead" in the counter board, prompt tokens, zone guide or anywhere else in the Skeleton, outside tests and the existing `beads` icon id', () => {
    const files = walk(join(root, 'skeleton'), (p) => /\.(ts|css|json|mjs)$/.test(p) && !/\.test\.ts$/.test(p));
    for (const d of ['skeleton/board', 'skeleton/prompt', 'skeleton/practice']) expect(files.filter((f) => rel(f).startsWith(`${d}/`)).length, d).toBeGreaterThan(0);
    const hits = files.filter((f) => /\brods?\b|\bbeads?\b/i.test(read(f).replace(/['"`]beads['"`]|^\s*beads:/gm, ''))).map(rel);
    expect(hits).toEqual([]);
  });

  it('takes the words of the doors only from the manifest (the hero action was removed by lean-ui)', () => {
    const home = stripComments(read(join(root, 'skeleton/shell/home.ts')));
    expect(home).not.toContain('model.featured)');
    // screens-look: a door is a link whose name is the App's own title from the manifest.
    // home-alive: the door is built by createDoor, which is given the title, route and picture from the manifest.
    const door = /createDoor\([^\n]*\n/.exec(home)?.[0] ?? '';
    expect(door).toContain('app.title');
    expect(door).not.toMatch(/['"`][A-Z][a-z]+ [A-Z][a-z]+['"`]/);
  });
});

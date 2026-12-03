import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFiles, checkRepo, readAppIds, readAppNames, stripComments } from '../scripts/check-boundaries.mjs';

// screens-look task 8 (Final checks, Req 4.1 to 4.8, 2.31, 3.17). These make the checkpoint lasting: they fail if a screens-look property goes
// missing, a run count is lowered, a test needs hardware or the network, an App name or AWS string slips into the new Skeleton code, a judging
// file starts to depend on the new look code, or a credential appears in any file.

const root = new URL('..', import.meta.url).pathname;
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

function walk(dir: string, accept: (p: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, accept, out);
    else if (accept(rel)) out.push(rel);
  }
  return out;
}

const testFiles = ['skeleton', 'scripts', 'tests', 'src', 'apps'].flatMap((d) => walk(d, (p) => p.endsWith('.test.ts')));
const lookTests = testFiles.filter((f) => read(f).includes('screens-look'));
const THIS = 'tests/lookFinal.test.ts';

// The Skeleton code this spec added: the board look, the layouts, the word count, the hand overlay and the new UI pieces.
const NEW_SKELETON = [
  'apps/abacus/board/draw.ts',
  'apps/abacus/board/look.ts',
  'apps/abacus/board/lozenge.ts',
  'apps/abacus/board/shade.ts',
  'apps/abacus/board/slide.ts',
  'apps/abacus/board/value.ts',
  'apps/abacus/work/lookLayout.ts',
  'skeleton/stage/hubLayout.ts',
  'skeleton/a11y/wordCount.ts',
  'apps/abacus/demo/handOverlay.ts',
  'skeleton/ui/components/doorArt.ts',
  'apps/abacus/work/valueReadout.ts',
  'apps/abacus/work/popBanner.ts',
  'skeleton/ui/components/bubbleFit.ts',
  'skeleton/ui/components/infoSheet.ts',
  'skeleton/ui/look.css',
];
const LOOK_MODULE = /(^|\/)(board\/(draw|look|lozenge|shade|slide|slideView|value)|stage\/(lookLayout|hubLayout)|a11y\/wordCount|demo\/handOverlay|ui\/components\/(doorArt|valueReadout|popBanner|bubbleFit|infoSheet)|ui\/look)/;

// The judging code (correctness.md): checkers, the tracking gate, the lesson engine and the abacus engine. None of it may read the look code.
const JUDGING = [
  ...walk('skeleton/checker', (p) => p.endsWith('.ts') && !p.endsWith('.test.ts')),
  ...walk('skeleton/gate', (p) => p.endsWith('.ts') && !p.endsWith('.test.ts')),
  'skeleton/lesson/engine.ts',
  'apps/abacus/checker.ts',
  'apps/abacus/soroban.ts',
  'apps/abacus/interpreter.ts',
  'apps/abacus/technique.ts',
  'apps/abacus/sumJudge.ts',
  'apps/abacus/solver.ts',
];

describe('8.1 the screens-look property suite (P32: the whole suite is the check)', () => {
  const design = read('.kiro/specs/screens-look/design.md');
  const rows = [...design.matchAll(/^\| (P\d+) \|(.*)\|\s*$/gm)].map((m) => ({ id: m[1] as string, cells: (m[2] as string).split('|').map((c) => c.trim()) }));

  it('design.md lists P1 to P32, each with a statement, a test location and the requirements it covers', () => {
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 32 }, (_, i) => `P${i + 1}`));
    for (const r of rows) {
      expect(r.cells[0]?.length, r.id).toBeGreaterThan(20);
      expect(r.cells[2], `${r.id} names requirements`).toMatch(/R\d+\.\d+|Look bar/);
    }
  });

  it('every property P1 to P30 is named by at least one screens-look test file, and P31 and P32 by this file', () => {
    expect(lookTests.length).toBeGreaterThanOrEqual(20);
    for (let n = 1; n <= 30; n++) expect(lookTests.some((f) => f !== THIS && new RegExp(`\\bP${n}\\b`).test(read(f))), `P${n}`).toBe(true);
    expect(read(THIS)).toMatch(/\bP31\b/);
    expect(read(THIS)).toMatch(/\bP32\b/);
  });

  it('every property test runs at least 100 cases: the global setting is 100 and no screens-look test lowers it', () => {
    expect(read('tests/setup.ts')).toMatch(/fc\.configureGlobal\(\{\s*numRuns:\s*100\s*\}\)/);
    for (const f of lookTests) for (const m of read(f).matchAll(/numRuns\s*:\s*(\d+)/g)) expect(Number(m[1]), `${f} sets numRuns`).toBeGreaterThanOrEqual(100);
    expect(lookTests.filter((f) => /fc\.assert\(/.test(read(f))).length).toBeGreaterThanOrEqual(10);
  });

  it('no screens-look test needs a camera, microphone, socket, network or AWS client, and all run under Node or jsdom', () => {
    const USE = /getUserMedia\(|new WebSocket\(|new XMLHttpRequest|\bfetch\(|new AudioContext\(|navigator\.mediaDevices|sendBeacon\(/;
    const AWS = /from\s+['"]@aws-sdk|new\s+BedrockRuntimeClient\(|createBedrockSonicClient\(/;
    for (const f of lookTests.filter((x) => x !== THIS)) {
      const code = stripComments(read(f));
      expect(code, f).not.toMatch(USE);
      expect(code, f).not.toMatch(AWS);
      const env = /@vitest-environment\s+(\w+)/.exec(read(f))?.[1];
      expect(env === undefined || env === 'jsdom' || env === 'node', `${f}: ${env}`).toBe(true);
    }
  });

  it('npm run build type-checks and runs the boundary check before bundling', () => {
    const build = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts.build ?? '';
    expect(build).toMatch(/tsc --noEmit/);
    expect(build).toMatch(/check-boundaries/);
    expect(read('tsconfig.json')).toMatch(/"strict":\s*true/);
  });
});

describe('8.2 boundary and scope (P31, Req 2.31, 3.17)', () => {
  it('the boundary check finds no violation anywhere', () => {
    expect(checkRepo(root)).toEqual([]);
  });

  it('the name scan covers every new Skeleton file and finds no App id or App name in it', () => {
    const files = NEW_SKELETON.map((path) => ({ path, text: read(path) }));
    expect(checkFiles(files.filter((f) => f.path.endsWith('.ts')), readAppIds(root), readAppNames(root))).toEqual([]);
    const APP_WORDS = /\b(abacus|soroban|rods?|beads?|photo run|phantom abacus|bones sign|braille|ghost ?writer)\b/i;
    for (const f of files) expect(stripComments(f.text), f.path).not.toMatch(APP_WORDS);
  });

  it('no new Skeleton file has an AWS string, and no file under skeleton/ imports from apps/ (except the discovery glob)', () => {
    for (const path of NEW_SKELETON) expect(stripComments(read(path)), path).not.toMatch(/AWS_|@aws-sdk|aws-sdk|amazonaws\.com|secret_access_key/i);
    for (const f of walk('skeleton', (p) => p.endsWith('.ts') && !p.endsWith('.test.ts') && p !== 'skeleton/shell/discovery.ts')) {
      for (const m of stripComments(read(f)).matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(m[1], `${f} imports ${m[1]}`).not.toMatch(/(^|\/)apps\//);
    }
  });

  it('the public entry adds the manifest type DoorArt, as a type, and none of the board look code; since true-skeleton task 4 it also gives an App the Look bar sizes and the bubble fit, so the App can lay out its own screen', () => {
    const index = stripComments(read('skeleton/index.ts'));
    expect(index).toMatch(/export type \{ DoorArt \} from '\.\/types\/lesson';/);
    // The generic pieces an App's own layout needs (true-skeleton task 4); the board look code itself now lives in the App.
    const allowed = new Set(['./ui/components/bubbleFit']);
    for (const m of index.matchAll(/from\s+['"]([^'"]+)['"]/g)) if (!allowed.has(m[1] as string)) expect(m[1], `index exports ${m[1]}`).not.toMatch(LOOK_MODULE);
  });

  it('no judging file reads the new look code, so the look cannot change a verdict', () => {
    for (const f of JUDGING) {
      const imports = [...stripComments(read(f)).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
      for (const spec of imports) expect(spec, `${f} imports ${spec}`).not.toMatch(LOOK_MODULE);
      expect(stripComments(read(f)), f).not.toMatch(/\bLOOK_[A-Z_]+\b|\bHUB_[A-Z_]+\b/);
    }
  });

  it('no file in the workspace holds a credential pattern', () => {
    const sources = ['skeleton', 'apps', 'scripts', 'src', 'tests', 'power', '.kiro'].flatMap((d) => {
      try {
        return walk(d, (p) => /\.(ts|mjs|js|json|md|css|html|yaml|yml|env)$/.test(p));
      } catch {
        return [];
      }
    });
    sources.push('README.md', 'index.html', 'package.json');
    expect(sources.length).toBeGreaterThan(100);
    const KEY = /\b(AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key\s*[=:]\s*\S{20,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/;
    // The relay tests plant one obvious sentinel key (AKIASENTINEL...) to prove it never leaks; that fake value is the only allowed match.
    for (const f of sources.filter((x) => x !== THIS)) expect(read(f).replace(/AKIASENTINELKEY\d{5}/g, ''), f).not.toMatch(KEY);
  });
});

describe('8.3 clean up (Req 4.8)', () => {
  it('leaves no screenshot, log or scratch file at the workspace root', () => {
    const top = readdirSync(root);
    for (const name of top) expect(name, name).not.toMatch(/\.(png|jpe?g|webm|log|tmp)$|^tmp|^scratch/i);
  });
});

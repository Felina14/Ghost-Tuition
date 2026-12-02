import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkRepo, stripComments } from '../scripts/check-boundaries.mjs';

// Final checks (spec task 23). These make the checkpoint lasting: they fail if a property goes
// missing, a run count is lowered, a test starts needing hardware or the network, an App or AWS
// name slips into /skeleton, or the README loses a required statement.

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

const testFiles = ['skeleton', 'scripts', 'server/src', 'tests', 'src', 'apps'].flatMap((d) => walk(d, (p) => p.endsWith('.test.ts')));
const skeletonSources = walk('skeleton', (p) => /\.(ts|css)$/.test(p) && !p.endsWith('.test.ts'));

describe('23.1 the property suite', () => {
  const design = read('.kiro/specs/skeleton-core/design.md');
  const rows = [...design.matchAll(/^\| (P\d+) \|(.*)\|\s*$/gm)].map((m) => ({ id: m[1] as string, cells: (m[2] as string).split('|').map((c) => c.trim()) }));

  it('design.md lists P1 to P32 with a property statement and the requirements it covers', () => {
    const ids = rows.map((r) => r.id);
    for (let n = 1; n <= 32; n++) expect(ids, `P${n}`).toContain(`P${n}`);
    for (const r of rows) {
      expect(r.cells[0]?.length, r.id).toBeGreaterThan(10);
      expect(r.cells.some((c) => /^\d+\.\d+/.test(c)), `${r.id} names requirements`).toBe(true);
    }
  });

  it('every property P1 to P32 appears in the title of at least one test', () => {
    const titles = testFiles.flatMap((f) => [...read(f).matchAll(/\b(?:describe|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2] as string));
    for (let n = 1; n <= 32; n++) expect(titles.some((t) => new RegExp(`\\bP${n}\\b`).test(t)), `P${n} has a test`).toBe(true);
  });

  it('every property test runs at least 100 cases: the global setting is 100 and nothing lowers it', () => {
    expect(read('tests/setup.ts')).toMatch(/fc\.configureGlobal\(\{\s*numRuns:\s*100\s*\}\)/);
    for (const f of testFiles.filter((x) => x !== 'tests/final-checks.test.ts')) {
      for (const m of read(f).matchAll(/numRuns\s*:\s*(\d+)/g)) expect(Number(m[1]), `${f} sets numRuns`).toBeGreaterThanOrEqual(100);
    }
    // The relay package has its own runner, which uses fast-check's default of 100.
    expect(read('server/vitest.config.ts')).not.toMatch(/numRuns/);
  });

  it('property tests use fast-check assertions (not just examples)', () => {
    const withAssert = testFiles.filter((f) => /fc\.assert\(/.test(read(f)));
    expect(withAssert.length).toBeGreaterThanOrEqual(15);
  });
});

describe('23.1 no test needs a camera, microphone or network', () => {
  // These files mention the forbidden names only as data: regular expressions or sample source text
  // for the boundary check and the static "no network call" checks.
  const MENTIONS_AS_DATA = new Set([
    'skeleton/shell/registry.test.ts',
    'skeleton/author/author.test.ts',
    'skeleton/tracker/tracker.test.ts',
    'scripts/check-boundaries.test.ts',
    'tests/final-checks.test.ts',
    'tests/photoRunBoundary.test.ts',
    'tests/lookFinal.test.ts',
  ]);
  const USE = /getUserMedia\(|new WebSocket\(|new XMLHttpRequest|\bfetch\(|new AudioContext\(|navigator\.mediaDevices|sendBeacon\(/;
  const NETWORK_IMPORT = /from\s+['"](?:ws|undici|axios|node-fetch|node:net|node:http|node:https|node:dgram|node:tls|node:dns)['"]/;
  const REAL_AWS = /new\s+BedrockRuntimeClient\(|createBedrockSonicClient\(|createBrowserCameraSource\(|createBrowserMicCapture\(|createMediaPipeFactory\(/;

  it('scans a meaningful number of test files', () => {
    expect(testFiles.length).toBeGreaterThanOrEqual(35);
  });
  it('no test calls a camera, microphone, socket or network API', () => {
    for (const f of testFiles.filter((x) => !MENTIONS_AS_DATA.has(x))) expect(read(f), f).not.toMatch(USE);
  });
  it('no test, including the ones that mention those names as data, imports a network module or builds a real device or AWS client', () => {
    for (const f of testFiles) {
      const code = stripComments(read(f));
      expect(code, f).not.toMatch(NETWORK_IMPORT);
      // landmarkers.test.ts builds the real MediaPipe factory only with a fake `load` argument (it records the options and never loads the
      // package), so those calls, and only those, are allowed there.
      const checked = f === 'skeleton/tracker/landmarkers.test.ts' ? code.replace(/createMediaPipeFactory\(\s*[\w.]+\s*,\s*load\s*\)/g, 'createMediaPipeFactoryWithFakeLoad') : code;
      if (f !== 'tests/final-checks.test.ts') expect(checked, f).not.toMatch(REAL_AWS);
    }
  });
  it('no test asks for a browser, so all of them run under Node (jsdom where a DOM is needed)', () => {
    for (const f of testFiles) {
      const env = /@vitest-environment\s+(\w+)/.exec(read(f))?.[1];
      expect(env === undefined || env === 'jsdom' || env === 'node', `${f}: ${env}`).toBe(true);
    }
    expect(read('vitest.config.ts')).toMatch(/environment:\s*'node'/);
  });
});

describe('23.2 /skeleton has no App names and no AWS strings', () => {
  const APP_NAMES = /\b(abacus|soroban|braille|perkins|ghostwriter|ghost writer|phantom abacus|bones sign|asl)\b/i;

  it('the boundary check finds no violation anywhere (apps, skeleton and the relay)', () => {
    expect(checkRepo(root)).toEqual([]);
  });
  it('no source file in /skeleton names an App, and no App folder name appears as a string', () => {
    expect(skeletonSources.length).toBeGreaterThan(60);
    for (const f of skeletonSources) expect(stripComments(read(f)), f).not.toMatch(APP_NAMES);
    for (const name of readdirSync(join(root, 'apps')).filter((n) => statSync(join(root, 'apps', n)).isDirectory())) {
      for (const f of skeletonSources) expect(stripComments(read(f)), `${f} names app "${name}"`).not.toContain(`'${name}'`);
    }
  });
  it('no source file in /skeleton has an AWS string, an AWS SDK import or a key', () => {
    for (const f of skeletonSources) {
      const code = stripComments(read(f));
      expect(code, f).not.toMatch(/AWS_|@aws-sdk|aws-sdk|\b(AKIA|ASIA)[A-Z0-9]{16}\b|secret_access_key/i);
    }
  });
  it('the shipped host entry and the built bundle sources hold no AWS values either', () => {
    expect(stripComments(read('src/main.ts'))).not.toMatch(/AWS_|@aws-sdk|AKIA/);
    expect(read('index.html')).not.toMatch(/AWS_|@aws-sdk|AKIA/);
  });
  it('/skeleton imports nothing from /apps (except the discovery glob), /server or _planning', () => {
    for (const f of skeletonSources.filter((x) => x.endsWith('.ts') && x !== 'skeleton/shell/discovery.ts')) {
      const imports = [...stripComments(read(f)).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
      for (const spec of imports) expect(spec, `${f} imports ${spec}`).not.toMatch(/(^|\/)(apps|server|_planning)\//);
    }
  });
});

describe('23.3 the README', () => {
  const readme = read('README.md');

  it('says Ghost Tuition is a practice companion and not a replacement for human teachers', () => {
    expect(readme).toMatch(/practice companion/i);
    expect(readme).toMatch(/not a replacement for human teachers/i);
  });
  it('says Bones Sign is a practice companion, not a replacement for Deaf teachers, and checks single isolated signs only', () => {
    expect(readme).toMatch(/Deaf teachers/);
    expect(readme).toMatch(/single, isolated signs|single isolated signs/i);
  });
  it('lists the reference laptop from the design', () => {
    expect(readme).toMatch(/reference laptop/i);
    expect(readme).toMatch(/MacBook Air with M1/);
    expect(readme).toMatch(/640\s*(×|x)\s*480/);
  });
  it('has a measured frame rate section that states the result honestly', () => {
    expect(readme).toMatch(/^## Measured frame rate/m);
    expect(readme).toMatch(/\?bench=1/);
    expect(readme).toMatch(/not (yet )?measured|Pending/i);
  });
  it('has a limits section that lists what the human checks still have to confirm', () => {
    expect(readme).toMatch(/^## Limits/m);
    for (const topic of ['hand label', 'frame rate', 'relay', 'screen reader', 'real camera']) expect(readme.toLowerCase(), topic).toContain(topic);
  });
  it('documents the relay settings without any key', () => {
    expect(readme).toMatch(/VITE_VOICE_RELAY_URL/);
    expect(readme).not.toMatch(/\b(AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key/i);
  });
  it('states the licence', () => {
    expect(readme).toMatch(/MIT/);
  });
});

// Task 13 of spec app-braille (13.1 to 13.3): every property is present and runs at least 100 cases, the boundaries hold, and no secret and no AWS resource was
// added. The checks that need a person (13.4 to 13.10) are not here: they stay open in tasks.md and in the READMEs.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkRepo } from '../scripts/check-boundaries.mjs';

const root = process.cwd();
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string, keep: (p: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel, keep));
    else if (keep(rel)) out.push(rel);
  }
  return out;
}
const j = (...parts: string[]): string => parts.join('');
const strip = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const SELF = 'tests/braille-final.test.ts';
/** The tests of this spec: the App's own, the host ones, and the Skeleton tests of the additions G1 to G7. */
const brailleTests = [
  ...walk('apps/braille/tests', (p) => p.endsWith('.test.ts')),
  ...walk('tests', (p) => /^tests\/braille-.*\.test\.ts$/.test(p) && p !== SELF),
  'skeleton/manifest/keysPad.test.ts',
  'skeleton/types/inputsAndSteps.test.ts',
  'skeleton/session/keys.test.ts',
  'skeleton/session/commitSteps.test.ts',
  'skeleton/session/commitRun.test.ts',
  'skeleton/session/appText.test.ts',
  'skeleton/session/appLines.test.ts',
  'skeleton/ui/partMatch.test.ts',
  'skeleton/pad/model.test.ts',
  'skeleton/pad/pad.test.ts',
  'skeleton/illustration/illustration.test.ts',
  'skeleton/readout/readout.test.ts',
  'skeleton/gate/handNotices.test.ts',
  'skeleton/voice/cooldownSlot.test.ts',
  'skeleton/ui/components/overlayDetail.test.ts',
  'skeleton/shell/keysPadMount.test.ts',
  'skeleton/shell/illusReadoutMount.test.ts',
  'skeleton/shell/commitMount.test.ts',
  'skeleton/constants.test.ts',
];
const design = read('.kiro/specs/app-braille/design.md');
const requirements = read('.kiro/specs/app-braille/requirements.md');

/** requirement number to its count of top-level acceptance criteria. */
function criteriaCounts(): Map<number, number> {
  const counts = new Map<number, number>();
  let current = 0;
  for (const line of requirements.split('\n')) {
    const h = /^### Requirement (\d+):/.exec(line);
    if (h) {
      current = Number(h[1]);
      counts.set(current, 0);
    } else if (current > 0 && /^\d+\. /.test(line)) counts.set(current, (counts.get(current) ?? 0) + 1);
  }
  return counts;
}

describe('13.1 every property is present and runs at least 100 cases (Req 19.1 to 19.21)', () => {
  const text = brailleTests.map(read).join('\n');
  const counts = criteriaCounts();
  for (let n = 1; n <= 28; n++) {
    it(`P${n} appears in a test and in the design table, with requirements that exist`, () => {
      expect(text).toMatch(new RegExp(`\\bP${n}\\b`));
      const row = design.split('\n').find((l) => new RegExp(`^\\| P${n}( \\S+)? \\|`).test(l));
      expect(row, `design row P${n}`).toBeDefined();
      const refs = (row as string).trim().replace(/\|$/, '').split('|').pop()?.trim() ?? '';
      expect(refs).toMatch(/\d/);
      for (const m of refs.matchAll(/\b(\d+)\.(\d+)\b/g)) expect(Number(m[2]), `P${n} cites ${m[0]}`).toBeLessThanOrEqual(counts.get(Number(m[1])) ?? 0);
    });
  }

  it('sets the run count once, at 100, and no test sets a smaller one', () => {
    expect(read('tests/setup.ts')).toMatch(/numRuns:\s*100\b/);
    for (const f of brailleTests) for (const m of read(f).matchAll(/numRuns:\s*(\d+)/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(100);
  });

  it('uses fast-check for the judging rules: the chord, the checker, the letter table, the wording and the recap each have a property test', () => {
    for (const f of ['apps/braille/tests/interpreter.test.ts', 'apps/braille/tests/checker.test.ts', 'apps/braille/tests/patterns.test.ts', 'apps/braille/tests/wording.test.ts', 'apps/braille/tests/recap.test.ts']) {
      expect(read(f), f).toMatch(/fc\.assert\(/);
    }
  });

  it('needs no camera, microphone, network or AWS call in any test of this spec', () => {
    const forbidden = new RegExp([j('get', 'UserMedia\\('), j('new Web', 'Socket\\('), j('new XMLHttp', 'Request'), j('\\bfe', 'tch\\s*\\(\\s*[\'"`]https?:'), j('@aws-', 'sdk'), j('new Audio', 'Context\\(')].join('|'));
    for (const f of brailleTests) expect(strip(read(f)), f).not.toMatch(forbidden);
  });

  it('has the Interpreter, checker and wording tests built from frames and keys made in the test, never from a recording or a device', () => {
    for (const f of walk('apps/braille/tests', (p) => p.endsWith('.test.ts'))) expect(read(f), f).not.toMatch(/recordings\/|\.webm|\.mp4/);
  });
});

describe('13.2 the boundary holds (Req 1.10, 1.11, 15.1, 15.3, 15.4, 19.19)', () => {
  it('finds no violation in the repository', () => {
    expect(checkRepo(root)).toEqual([]);
  });

  it('has no pointer, key, DOM, canvas, audio, socket, clock, random number or deep Skeleton import in the App\'s own code', () => {
    const files = walk('apps/braille', (p) => p.endsWith('.ts') && !p.includes('/tests/'));
    expect(files.length).toBeGreaterThanOrEqual(7);
    const forbidden = new RegExp(
      ['add' + 'EventListener', 'PointerEvent', 'MouseEvent', 'KeyboardEvent', 'TouchEvent', 'get' + 'Context', 'HTMLCanvasElement', 'Audio' + 'Context', 'Web' + 'Socket', 'get' + 'UserMedia', 'navigator\\.', 'document\\.', 'window\\.', '\\bDate\\b', 'Math\\.random', 'requestAnimationFrame', 'set(?:Timeout|Interval)'].join('|'),
    );
    for (const f of files) {
      const code = strip(read(f));
      expect(code, f).not.toMatch(forbidden);
      for (const m of code.matchAll(/from\s+'([^']+)'/g)) if ((m[1] as string).includes('skeleton/')) expect(m[1], f).toMatch(/skeleton\/index$/);
    }
  });

  it('has no App name, Braille or Perkins term, letter table, App-specific branch or chord-specific code in /skeleton', () => {
    const files = walk('skeleton', (p) => /\.(ts|css)$/.test(p) && !/\.test\.ts$/.test(p));
    expect(files.length).toBeGreaterThan(100);
    for (const f of files) {
      expect(strip(read(f)), f).not.toMatch(/braille|perkins|chord/i);
      expect(strip(read(f)), f).not.toMatch(/===?\s*['"]braille['"]|['"]braille['"]\s*===?/i);
    }
  });

  it('puts the App under /apps and the additions in generic Skeleton folders, and imports nothing from /apps into /skeleton', () => {
    for (const f of walk('skeleton', (p) => p.endsWith('.ts') && !/\.test\.ts$/.test(p) && p !== 'skeleton/shell/discovery.ts')) {
      for (const m of strip(read(f)).matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(m[1], f).not.toMatch(/(^|\/)apps\//);
    }
    for (const dir of ['skeleton/pad', 'skeleton/illustration', 'skeleton/readout']) expect(walk(dir, (p) => p.endsWith('.ts')).length, dir).toBeGreaterThan(0);
  });
});

describe('13.3 no secret and no AWS resource was added (Req 16.2, 16.3)', () => {
  const files = [
    ...walk('apps/braille', () => true),
    ...walk('skeleton/pad', () => true),
    ...walk('skeleton/illustration', () => true),
    ...walk('skeleton/readout', () => true),
    'skeleton/gate/handNotices.ts',
    'skeleton/session/keys.ts',
    'skeleton/session/appText.ts',
    'skeleton/ui/partMatch.ts',
    'skeleton/manifest/keysPad.ts',
    ...brailleTests,
    SELF,
    '.kiro/specs/app-braille/requirements.md',
    '.kiro/specs/app-braille/design.md',
    '.kiro/specs/app-braille/tasks.md',
    'README.md',
  ];
  const REGION = j('\\b(?:us|eu|ap|sa|ca|af|me)-(?:north|south|east|west|central|northeast|southeast|southwest)-\\d\\b');
  const KEYS = [
    j('AK', 'IA[0-9A-Z]{16}'),
    j('AS', 'IA[0-9A-Z]{16}'),
    j('aws_', 'secret', '_access_key'),
    j('-----BEGIN [A-Z ]*', 'PRIVATE KEY-----'),
    j('arn:', 'aws:'),
    j('amazon', 'aws\\.com'),
    j('(?:api|secret|access)[_-]?key\\s*[:=]\\s*[\'"][^\'"]{8,}'),
    j('Bear', 'er [A-Za-z0-9._-]{20,}'),
  ];
  const secrets = new RegExp([...KEYS, REGION].join('|'), 'i');
  /** The root README already names the Regions in which Transcribe streaming is not offered, so only its keys, tokens and endpoints are checked there, and Regions only in its Air Braille text. */
  const secretsNoRegion = new RegExp(KEYS.join('|'), 'i');

  it('has no key, token, ARN, endpoint or Region name in any file of this spec, the App, the new Skeleton code, the tests or the README', () => {
    for (const f of files.filter((p) => p !== 'README.md')) expect(read(f), f).not.toMatch(secrets);
    expect(read('README.md')).not.toMatch(secretsNoRegion);
    const airBraille = read('README.md').split('\n').filter((l) => /Air Braille|app-braille/.test(l)).join('\n');
    expect(airBraille).not.toMatch(secrets);
  });

  it('adds no server code, no IAM file, no deployment file and no infrastructure file for the App', () => {
    expect(walk('apps/braille', () => true).filter((p) => /(^|\/)(server|iam)\/|\.ya?ml$|Dockerfile|cdk|terraform|apprunner|cloudformation/i.test(p))).toEqual([]);
    for (const f of walk('server/src', (p) => p.endsWith('.ts')).concat(walk('server/iam', () => true))) expect(read(f), f).not.toMatch(/braille|perkins/i);
  });

  it('imports no AWS SDK in the App or in the new Skeleton code, and reaches no network from the App', () => {
    for (const f of files.filter((p) => p.endsWith('.ts') && !/\.test\.ts$/.test(p) && p !== SELF)) {
      const code = strip(read(f));
      expect(code, f).not.toMatch(new RegExp(j('@aws-', 'sdk')));
      expect(code, f).not.toMatch(new RegExp(j('\\bfe', 'tch\\s*\\(')));
    }
  });

  it('has no Region or resource name in the App README, which says nothing has been deployed', () => {
    const readme = read('apps/braille/README.md');
    expect(readme).toMatch(/nothing has been deployed/i);
    expect(readme).toMatch(/creates no AWS resource/);
  });

  it('keeps the human checks of task 13 open in tasks.md, and does not check them off', () => {
    const tasks = read('.kiro/specs/app-braille/tasks.md');
    for (const n of ['13.4', '13.5', '13.6', '13.7', '13.8', '13.9', '13.10']) expect(tasks, n).toMatch(new RegExp(`^  - \\[ \\] ${n.replace('.', '\\.')} .*\\(needs human\\)`, 'm'));
  });
});

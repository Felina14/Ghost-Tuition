import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Checkpoint for spec app-braille (task 7: pure logic complete). It makes the checkpoint lasting: it fails if a property of the pure logic goes missing, if
// tasks.md or design.md point at a requirement that does not exist, if a test lowers the run count, or if the pure modules reach for a camera, a clock or the
// network. All 28 properties are required from task 11 on.

const root = new URL('..', import.meta.url).pathname;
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

const SELF = 'tests/braille-checkpoint.test.ts';
const brailleTests = [...walk('apps/braille/tests').filter((f) => f.endsWith('.test.ts')), ...walk('tests').filter((f) => /^tests\/braille-.*\.test\.ts$/.test(f) && f !== SELF)];
const skeletonTests = [
  'skeleton/session/keys.test.ts',
  'skeleton/session/commitSteps.test.ts',
  'skeleton/session/appText.test.ts',
  'skeleton/ui/partMatch.test.ts',
  'skeleton/manifest/keysPad.test.ts',
  'skeleton/constants.test.ts',
  'skeleton/types/inputsAndSteps.test.ts',
  'skeleton/pad/model.test.ts',
  'skeleton/pad/pad.test.ts',
  'skeleton/session/commitRun.test.ts',
  'skeleton/session/appLines.test.ts',
  'skeleton/gate/handNotices.test.ts',
  'skeleton/illustration/illustration.test.ts',
  'skeleton/readout/readout.test.ts',
];
const titles = [...brailleTests, ...skeletonTests].flatMap((f) => [...read(f).matchAll(/\b(?:describe|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => ({ file: f, title: m[2] as string })));

const design = read('.kiro/specs/app-braille/design.md');
const tasks = read('.kiro/specs/app-braille/tasks.md');
const requirements = read('.kiro/specs/app-braille/requirements.md');

/** Requirement number to its count of top-level acceptance criteria, read from requirements.md. */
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

/** The properties whose code exists after task 11 and must have a test: all 28. */
const PURE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28];

describe('app-braille checkpoint: pure logic is complete', () => {
  it('has the 28 properties in design.md, each with a number and a requirement list', () => {
    const rows = [...design.matchAll(/^\| P(\d+)( ✱)? \| (.*) \| ([^|]*) \|\s*$/gm)].map((m) => ({ id: Number(m[1]), refs: m[4] as string }));
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    for (const r of rows) expect(r.refs, `P${r.id}`).toMatch(/\d/);
  });

  it.each(PURE)('has a test titled with P%i in the App or the Skeleton tests', (n) => {
    const hit = titles.filter((t) => new RegExp(`\\bP${n}\\b`).test(t.title));
    expect(hit.length, `no describe or it title names P${n}`).toBeGreaterThan(0);
  });

  it('points every requirement number in tasks.md at a criterion that exists', () => {
    const counts = criteriaCounts();
    expect(counts.size).toBe(19);
    const bad: string[] = [];
    for (const line of tasks.split('\n')) {
      if (!/_Requirements:/.test(line)) continue;
      for (const m of line.matchAll(/\b(\d+)\.(\d+)\b/g)) {
        const req = Number(m[1]);
        const crit = Number(m[2]);
        if (!(counts.has(req) && crit >= 1 && crit <= (counts.get(req) ?? 0))) bad.push(`${m[0]} in "${line.trim().slice(0, 60)}"`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('points every "Req n.m" in design.md at a criterion that exists', () => {
    const counts = criteriaCounts();
    const bad: string[] = [];
    for (const m of design.matchAll(/\bReq (\d+)\.(\d+)\b/g)) {
      const req = Number(m[1]);
      const crit = Number(m[2]);
      if (!(counts.has(req) && crit >= 1 && crit <= (counts.get(req) ?? 0))) bad.push(m[0]);
    }
    expect(bad).toEqual([]);
  });

  it('runs every property at least 100 times: the setup sets it once and no test sets a lower count', () => {
    expect(read('tests/setup.ts')).toMatch(/numRuns:\s*(\d+)/);
    expect(Number(/numRuns:\s*(\d+)/.exec(read('tests/setup.ts'))?.[1])).toBeGreaterThanOrEqual(100);
    for (const f of [...brailleTests, ...skeletonTests]) {
      for (const m of read(f).matchAll(/numRuns:\s*(\d+)/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(100);
    }
  });

  it('needs no camera, microphone, network or AWS call in any App or new Skeleton test', () => {
    // The names are joined from pieces: the repository's own checks read this file too.
    const forbidden = new RegExp(['get' + 'UserMedia', 'media' + 'Devices', 'Audio' + 'Context', 'Web' + 'Socket', '\\bfe' + 'tch\\s*\\(', 'XMLHttp' + 'Request', '@aws-' + 'sdk', 'AWS_' + '[A-Z]', 'new\\s+Media' + 'Stream'].join('|'));
    for (const f of [...brailleTests, ...skeletonTests]) expect(read(f), f).not.toMatch(forbidden);
  });

  it('keeps the pure App modules free of a clock, random numbers, the DOM and the network', () => {
    const modules = ['constants', 'patterns', 'interpreter', 'checker', 'wording', 'recap'].map((m) => `apps/braille/${m}.ts`);
    const forbidden = /\bDate\b|\bMath\.random\b|\bdocument\b|\bwindow\b|\baddEventListener\b|\bperformance\.now\b|\bsetTimeout\b|\bsetInterval\b|\bfetch\s*\(|\bgetContext\b|localStorage|sessionStorage/;
    for (const f of modules) expect(read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), f).not.toMatch(forbidden);
  });

  it('imports only the public Skeleton entry in every App module', () => {
    for (const f of walk('apps/braille').filter((p) => p.endsWith('.ts') && !p.includes('/tests/'))) {
      for (const m of read(f).matchAll(/from\s+'([^']+)'/g)) {
        const spec = m[1] as string;
        if (spec.includes('skeleton/')) expect(spec, f).toMatch(/skeleton\/index$/);
      }
    }
  });

  it('keeps the new Skeleton modules generic: no App name, letter table or Braille term', () => {
    const files = ['skeleton/session/keys.ts', 'skeleton/session/appText.ts', 'skeleton/session/steps.ts', 'skeleton/ui/partMatch.ts', 'skeleton/manifest/keysPad.ts', 'skeleton/manifest/steps.ts', 'skeleton/constants.ts', 'skeleton/pad/model.ts', 'skeleton/pad/pad.ts', 'skeleton/illustration/illustration.ts', 'skeleton/readout/readout.ts', 'skeleton/gate/handNotices.ts', 'skeleton/session/appText.ts', 'skeleton/ui/components/overlay.ts', 'skeleton/voice/coach.ts', 'skeleton/session/controller.ts', 'skeleton/shell/lessonScreen.ts', 'skeleton/ui/components.css'];
    for (const f of files) expect(read(f), f).not.toMatch(/braille|perkins|chord/i);
  });

  it('keeps no secret or credential in the App or its spec files', () => {
    const files = [...walk('apps/braille'), '.kiro/specs/app-braille/requirements.md', '.kiro/specs/app-braille/design.md', '.kiro/specs/app-braille/tasks.md'];
    const secret = new RegExp(['AK' + 'IA[0-9A-Z]{16}', 'aws_' + 'secret_access_key', '-----BEGIN [A-Z ]*' + 'PRIVATE KEY-----'].join('|'), 'i');
    for (const f of files) expect(read(f), f).not.toMatch(secret);
  });

  it('has Task 1 to 7 and 10 to 12 marked done in tasks.md (8 and 9 each keep one human check open)', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 10, 11, 12]) expect(tasks, `task ${n}`).toMatch(new RegExp(`^- \\[x\\] ${n}\\. `, 'm'));
  });
});

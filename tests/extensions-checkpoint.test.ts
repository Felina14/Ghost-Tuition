import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Checkpoint for spec skeleton-extensions (task 9). It makes the checkpoint lasting: it fails if a property of the
// pure logic goes missing, if design.md points at a requirement that does not exist, or if a new test lowers the run
// count. The "no camera, microphone or network" rule and P1 to P32 are covered by tests/final-checks.test.ts, which
// scans every test file, the new ones included.

const root = new URL('..', import.meta.url).pathname;
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else if (rel.endsWith('.test.ts')) out.push(rel);
  }
  return out;
}

const testFiles = ['skeleton', 'scripts', 'server/src', 'tests', 'src'].flatMap((d) => walk(d));
// This file's own titles name the properties, so they must not count as the tests that cover them.
const SELF = 'tests/extensions-checkpoint.test.ts';
const titles = testFiles.filter((f) => f !== SELF).flatMap((f) => [...read(f).matchAll(/\b(?:describe|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => ({ file: f, title: m[2] as string })));

const design = read('.kiro/specs/skeleton-extensions/design.md');
const requirements = read('.kiro/specs/skeleton-extensions/requirements.md');

/** requirement number to its count of acceptance criteria, read from requirements.md. */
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

interface Row { readonly id: number; readonly property: string; readonly refs: string }
function rows(): Row[] {
  return [...design.matchAll(/^\| P(\d+) \|(.*)\|\s*$/gm)]
    .map((m) => ({ id: Number(m[1]), cells: (m[2] as string).split('|').map((c) => c.trim()) }))
    .filter((r) => r.id >= 33)
    .map((r) => {
      // The first table has Property, Generators, Requirements and a Req 16 item; the second has Property and Requirements.
      const first = r.cells.length === 4;
      const refs = [first ? r.cells[2] : r.cells[1], first ? r.cells[3] : ''].join(', ');
      return { id: r.id, property: r.cells[0] as string, refs: refs.replace(/\d+\.\d+ \(skeleton-core\)/g, '') };
    });
}

/** Properties whose code is part of the pure logic and must have a test now. P48 comes with push-to-talk (task 14), P54 to P56 with the relay. */
const PURE: number[] = [...Array.from({ length: 15 }, (_, i) => 33 + i), 49, 50, 51, 52, 53, 57];

describe('9 checkpoint: pure logic of skeleton-extensions', () => {
  it('design.md lists P33 to P57, each with a property statement', () => {
    const ids = rows().map((r) => r.id);
    for (let n = 33; n <= 57; n++) expect(ids, `P${n}`).toContain(n);
    for (const r of rows()) expect(r.property.length, `P${r.id}`).toBeGreaterThan(20);
  });

  it('every requirement reference in those rows names an acceptance criterion that exists in requirements.md', () => {
    const counts = criteriaCounts();
    expect(counts.size).toBe(16);
    for (const r of rows()) {
      const refs = [...r.refs.matchAll(/\b(\d{1,2})\.(\d{1,2})\b/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
      expect(refs.length, `P${r.id} names requirements`).toBeGreaterThan(0);
      for (const [req, crit] of refs) {
        expect(counts.has(req), `P${r.id}: requirement ${req}`).toBe(true);
        expect(crit, `P${r.id}: ${req}.${crit}`).toBeGreaterThanOrEqual(1);
        expect(crit, `P${r.id}: ${req}.${crit} is past the last criterion`).toBeLessThanOrEqual(counts.get(req) ?? 0);
      }
    }
  });

  it('P33 to P47, P49 to P53 and P57 each appear in the title of at least one test', () => {
    for (const n of PURE) expect(titles.some((t) => new RegExp(`\\bP${n}\\b`).test(t.title)), `P${n} has a test`).toBe(true);
  });

  it('each of those tests is a fast-check property in a file that runs without hardware, and no test lowers the run count', () => {
    for (const n of PURE) {
      const files = [...new Set(titles.filter((t) => new RegExp(`\\bP${n}\\b`).test(t.title)).map((t) => t.file))];
      expect(files.some((f) => /fc\.assert\(/.test(read(f))), `P${n} is a property test`).toBe(true);
    }
    expect(read('tests/setup.ts')).toMatch(/fc\.configureGlobal\(\{\s*numRuns:\s*100\s*\}\)/);
    for (const f of testFiles) for (const m of read(f).matchAll(/numRuns\s*:\s*(\d+)/g)) expect(Number(m[1]), `${f} sets numRuns`).toBeGreaterThanOrEqual(100);
  });

  it('the later properties are not claimed yet: P48 and P54 to P56 belong to tasks 14 to 16', () => {
    // If one of these starts to exist this test reminds whoever added it to move it into PURE.
    for (const n of [48, 54, 55, 56]) {
      const has = titles.some((t) => new RegExp(`\\bP${n}\\b`).test(t.title));
      if (has) expect(PURE, `P${n} now has a test: add it to PURE in tests/extensions-checkpoint.test.ts`).toContain(n);
    }
  });
});

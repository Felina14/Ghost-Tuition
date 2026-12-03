// abacus-solver task 11.1: the Correctness Properties of design.md are all in the suite. Reads the spec and the test files as text; no camera, network or AWS.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..', '..', '..');
const design = readFileSync(join(repo, '.kiro/specs/abacus-solver/design.md'), 'utf8');
const requirements = readFileSync(join(repo, '.kiro/specs/abacus-solver/requirements.md'), 'utf8');

/** The rows of the Correctness Properties table: id, and the requirements cell (the last one). */
const rows = [...design.matchAll(/^\| (S\d+)(?: ✱)? \|(.*)\|\s*$/gm)].map((m) => {
  const cells = (m[2] as string).split('|').map((c) => c.trim());
  return { id: m[1] as string, requirements: cells[cells.length - 1] ?? '' };
});

/** Every test file of this spec's code: the App's tests, and the Skeleton's for the generic parts. */
function testFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '__snapshots__') out.push(...testFiles(p));
    else if (/\.test\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}
const tests = [...testFiles(join(repo, 'apps/abacus/tests')), ...['skeleton/manifest/sources.test.ts', 'skeleton/shell/sources.test.ts', 'tests/abacus-freeSession.test.ts'].map((f) => join(repo, f))].map((p) => readFileSync(p, 'utf8'));

/** The acceptance criteria numbers requirements.md defines, for example "6.3". */
const defined = new Set<string>();
for (const block of requirements.split(/^### Requirement (\d+):/m).slice(1).reduce<string[][]>((acc, v, i, all) => (i % 2 === 0 ? [...acc, [v, all[i + 1] ?? '']] : acc), [])) {
  const [n, body] = block as [string, string];
  for (const m of body.matchAll(/^(\d+)\. /gm)) defined.add(`${n}.${m[1]}`);
}
/** "1.1 to 1.6, 3.6" as single numbers. */
const expand = (cell: string): string[] =>
  cell.split(',').flatMap((part) => {
    const r = /^(\d+)\.(\d+) to (\d+)\.(\d+)$/.exec(part.trim());
    if (!r) return [part.trim()];
    return Array.from({ length: Number(r[4]) - Number(r[2]) + 1 }, (_v, k) => `${r[1]}.${Number(r[2]) + k}`);
  });

describe('abacus-solver: S1 to S19 are in the suite (task 11.1)', () => {
  it('design.md lists S1 to S19, once each, in order', () => {
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 19 }, (_v, i) => `S${i + 1}`));
  });

  it('every property maps to acceptance criteria that exist in requirements.md', () => {
    for (const r of rows) {
      const ids = expand(r.requirements);
      expect(ids.length, r.id).toBeGreaterThan(0);
      for (const id of ids) expect(defined.has(id), `${r.id} names ${id}`).toBe(true);
    }
  });

  it('every property is named by at least one test file', () => {
    for (const r of rows) expect(tests.some((t) => new RegExp(`\\b${r.id}\\b`).test(t)), r.id).toBe(true);
  });

  it('the exhaustive properties are loops over the whole grid, not random samples', () => {
    const exhaustive = readFileSync(join(repo, 'apps/abacus/tests/solver.exhaustive.test.ts'), 'utf8');
    expect(exhaustive).toMatch(/for \(let start = 0; start <= MAX_ANSWER; start\+\+\)/);
    expect(exhaustive).toMatch(/for \(let operand = 0; operand <= MAX_ANSWER; operand\+\+\)/);
    expect(exhaustive).not.toMatch(/fc\.assert/);
    expect(exhaustive).toMatch(/EXHAUSTIVE_TIMEOUT_MS = 30000/);
  });
});

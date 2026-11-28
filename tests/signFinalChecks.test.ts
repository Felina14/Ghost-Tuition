// Task 12 of spec app-sign: the suite covers every property, the README tells the truth, and the release check fails honestly.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import lesson from '../apps/sign/lesson.json';
import { main } from '../scripts/sign-release-check';

const read = (p: string): string => readFileSync(join(process.cwd(), p), 'utf8');

function walk(dir: string, keep: (p: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(process.cwd(), dir))) {
    const rel = `${dir}/${name}`;
    if (name === 'node_modules') continue;
    if (statSync(join(process.cwd(), rel)).isDirectory()) out.push(...walk(rel, keep));
    else if (keep(rel)) out.push(rel);
  }
  return out;
}

const signTests = walk('apps/sign/tests', (p) => p.endsWith('.test.ts')).concat(['tests/signEngine.test.ts', 'tests/signPractice.test.ts', 'tests/signEndToEnd.test.ts']);
const skeletonTests = walk('skeleton', (p) => p.endsWith('.test.ts'));
const signSigns = lesson.items.filter((i) => !i.id.startsWith('ask-'));

describe('12.1 every property is present', () => {
  const text = signTests.map(read).join('\n');
  for (let n = 1; n <= 31; n++) {
    it(`P${n} appears in a test and in the design table`, () => {
      expect(text).toMatch(new RegExp(`\\bP${n}\\b`));
      const row = read('.kiro/specs/app-sign/design.md').split('\n').find((l) => new RegExp(`^\\| P${n}( \\S+)? \\|`).test(l));
      expect(row, `design row P${n}`).toBeDefined();
      expect(row!.trim().replace(/\|$/, '').split('|').pop()!.trim()).toMatch(/\d/);
    });
  }
  const sk = skeletonTests.map(read).join('\n');
  for (let n = 1; n <= 6; n++) it(`SP${n} appears in a skeleton test`, () => expect(sk).toMatch(new RegExp(`\\bSP${n}\\b`)));
});

describe('12.2 no secrets in the sign app or its scripts', () => {
  const files = walk('apps/sign', (p) => /\.(ts|json|css|md)$/.test(p) && !p.includes('/tests/')).concat(walk('scripts', (p) => /sign-.*\.ts$/.test(p) && !p.endsWith('.test.ts')));
  it('contains no key-like text', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/\b(AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key|BEGIN [A-Z ]*PRIVATE KEY/i);
  });
});

describe('12.3 the release check is honest', () => {
  it('exits 1, lists all 12 signs and marks none reviewed', () => {
    const lines: string[] = [];
    const code = main([], undefined, { out: (t) => void lines.push(t), err: (t) => void lines.push(t) });
    const report = lines.join('\n');
    expect(code).toBe(1);
    expect(signSigns).toHaveLength(12);
    for (const s of signSigns) expect(report, s.id).toContain(s.id);
    for (const s of signSigns as { target?: { status?: string } }[]) expect(s.target?.status).not.toBe('reviewed');
  });
});

describe('12.4 the README matches the manifest', () => {
  const readme = read('apps/sign/README.md');
  it('has both disclaimer sentences', () => {
    expect(readme).toContain('Bones Sign is a practice companion, not a replacement for Deaf teachers.');
    expect(readme).toContain('Bones Sign checks single signs: handshape, location, movement and face. It does not understand sentences or grammar.');
  });
  it('has one table row per sign with the manifest status and take count', () => {
    for (const s of signSigns as unknown as { id: string; recordings: string[]; target: { status: string } }[]) {
      const row = readme.split('\n').find((l) => l.startsWith(`| ${s.id} |`));
      expect(row, s.id).toBeDefined();
      expect(row).toContain(s.target.status);
      expect(row).toContain(`| ${s.recordings.length} of 3 to 5 |`);
    }
  });
  it('states the limits and that no accuracy number exists', () => {
    for (const t of ['Left-handed', 'untuned', 'review', 'No accuracy number', 'sign:release-check', 'sign:confusion', '?test=1']) expect(readme, t).toContain(t);
  });
});

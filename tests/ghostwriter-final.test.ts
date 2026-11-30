// Task 12 of spec app-ghostwriter: every property is present, the boundaries hold, the READMEs tell the truth, and the stats cover the App.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkRepo } from '../scripts/check-boundaries.mjs';
import { collectStats } from '../scripts/stats.mjs';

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

const gwTests = [...walk('apps/ghostwriter/tests', (p) => p.endsWith('.test.ts')), ...walk('tests', (p) => /ghostwriter-.*\.test\.ts$/.test(p) && !p.endsWith('ghostwriter-final.test.ts')), 'skeleton/session/orderedSteps.test.ts', 'skeleton/session/steps.test.ts', 'skeleton/session/practiceObserver.test.ts', 'skeleton/shell/noGhostwriterNames.test.ts'];
const design = read('.kiro/specs/app-ghostwriter/design.md');

describe('12.1 every property is present', () => {
  const text = gwTests.map(read).join('\n');
  for (let n = 1; n <= 23; n++) {
    it(`P${n} appears in a test and in the design table with requirements`, () => {
      expect(text).toMatch(new RegExp(`\\bP${n}\\b`));
      const row = design.split('\n').find((l) => new RegExp(`^\\| P${n}( \\S+)? \\|`).test(l));
      expect(row, `design row P${n}`).toBeDefined();
      expect((row as string).trim().replace(/\|$/, '').split('|').pop()?.trim()).toMatch(/\d/);
    });
  }
  it('runs every property at least 100 cases and sets no smaller number in the App\'s or the host tests', () => {
    expect(read('tests/setup.ts')).toMatch(/numRuns:\s*100\b/);
    for (const f of gwTests) for (const m of read(f).matchAll(/numRuns:\s*(\d+)/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(100);
  });
});

describe('12.2 the boundary check', () => {
  it('finds no violation in the repo', () => {
    expect(checkRepo(root)).toEqual([]);
  });
  it('finds no pointer, canvas, audio, socket or deep import in the App\'s own code', () => {
    const files = walk('apps/ghostwriter', (p) => /\.(ts|css|json)$/.test(p) && !p.includes('/tests/'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files.filter((p) => p.endsWith('.ts'))) {
      const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/\b(addEventListener|PointerEvent|MouseEvent|TouchEvent|getContext|HTMLCanvasElement|AudioContext|WebSocket|getUserMedia|navigator\.mediaDevices|document\.|window\.)\b|skeleton\/[a-z]+\//);
    }
  });
  it('has no key-like text in the App or its README', () => {
    for (const f of walk('apps/ghostwriter', (p) => /\.(ts|json|css|md)$/.test(p))) expect(read(f), f).not.toMatch(/\b(AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key|BEGIN [A-Z ]*PRIVATE KEY/i);
  });
});

describe('12.3 the App README tells the truth', () => {
  const readme = read('apps/ghostwriter/README.md');
  it('says it is a practice companion', () => {
    expect(readme).toContain('Ghost Writer is a practice companion, not a replacement for a teacher.');
  });
  it('lists the honest limits of Requirement 17', () => {
    for (const t of ['isolated letters and short words', 'small authored Template set', 'free handwriting, spelling or sentences', 'one common school convention per script', 'grip, posture or pressure', 'unreliable', '`uncertain`, never a mistake']) expect(readme, t).toContain(t);
  });
  it('says the creative rhyme is not checked and the guarantee covers the plain Chant only', () => {
    expect(readme).toMatch(/creative rhyme is made by a language model that this App cannot check/);
    expect(readme).toMatch(/plain Chant/);
    expect(readme).toMatch(/not\*\* claimed for the creative rhyme/);
  });
  it('names G1 to G4 and marks the human items (needs human)', () => {
    for (const g of ['G1', 'G2', 'G3', 'G4']) expect(readme).toContain(g);
    expect(readme).toContain('## Open for a human (needs human)');
    for (const t of ['9.5', '9.6', '7.5', '8.7', '11.4', '12.5', '12.6']) expect(readme, t).toContain(t);
  });
  it('claims no measured accuracy: every results cell is "(needs human)"', () => {
    const rows = readme.split('\n').filter((l) => /^\| (touch|air pen) \|/.test(l));
    expect(rows).toHaveLength(4);
    for (const r of rows) expect(r.split('|').slice(3, -1).every((c) => c.trim() === '(needs human)'), r).toBe(true);
    expect(readme).not.toMatch(/\d+(\.\d+)?\s*%\s*(accurate|accuracy)/i);
  });
  it('the manifest card also says practice companion', () => {
    // first-run-fixes: the card says it once, as the first lesson note, and not in the description.
    const m = JSON.parse(read('apps/ghostwriter/lesson.json')) as { description: string; lessonNotes?: string[] };
    expect(m.lessonNotes?.[0]).toBe('A practice companion, not a replacement for teachers.');
    expect(m.description).not.toMatch(/practice companion/i);
  });
});

describe('12.4 the stats and the root README', () => {
  it('counts the App, and the root README table has the same count and links the App README', () => {
    const rows = collectStats(root) as { name: string; lines: number }[];
    const gw = rows.find((r) => r.name === 'apps/ghostwriter');
    expect(gw?.lines).toBeGreaterThan(0);
    const readme = read('README.md');
    expect(readme).toContain(`| \`apps/ghostwriter\` | ${gw?.lines} |`);
    expect(readme).toContain('(apps/ghostwriter/README.md)');
  });
  it('does not claim measured accuracy in the root README', () => {
    const para = read('README.md').split('\n').find((l) => l.includes('**Ghost Writer**')) ?? '';
    expect(para).toContain('no accuracy has been measured yet');
    expect(para).not.toMatch(/\d\s*%/);
  });
});

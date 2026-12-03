// true-skeleton P102 (task 9.2.1, Req 8.4): `scripts/stats` counts /skeleton, apps/abacus and apps/run, and its code count leaves out blank lines, comments
// and tests. The reference for `codeLines` is a hand-counted table, not a second copy of the rule.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codeLines, collectStats, count, countCode } from './stats.mjs';

const root = join(import.meta.dirname, '..');

describe('P102: scripts/stats', () => {
  it('prints three non-negative counts for /skeleton, apps/abacus and apps/run, in both modes', () => {
    for (const args of [[], ['--code']]) {
      const out = execFileSync(process.execPath, [join(root, 'scripts/stats.mjs'), ...args], { cwd: root, encoding: 'utf8' });
      for (const name of ['skeleton', 'apps/abacus', 'apps/run']) {
        const m = new RegExp(`\\| \`${name}\` \\| (\\d+) \\|`).exec(out);
        expect(m, `${args.join(' ')} ${name}`).not.toBeNull();
        expect(Number(m![1])).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('the code count is at most the line count for every folder, and both list the same folders', () => {
    const all = collectStats(root);
    const code = collectStats(root, countCode);
    expect(code.map((r) => r.name)).toEqual(all.map((r) => r.name));
    for (const [i, r] of code.entries()) expect(r.lines, r.name).toBeLessThanOrEqual(all[i]!.lines);
    expect(count(join(root, 'nope'))).toBe(0);
    expect(countCode(join(root, 'nope'))).toBe(0);
  });

  it('counts code lines as in the hand-counted table', () => {
    const TABLE: readonly (readonly [string, number])[] = [
      ['', 0],
      ['const a = 1;\n', 1],
      ['// only a comment\n\n   \n', 0],
      ['/* one\n two\n three */\nconst b = 2; // trailing\n', 1],
      ["const url = 'https://x.y'; /* x */ const c = 3;\n", 1],
      ['.a { color: red; }\n/* css comment */\n\n.b {}\n', 2],
      ['/** doc */\nexport function f() {\n  return 1;\n}\n', 3],
    ];
    for (const [text, n] of TABLE) expect(codeLines(text), JSON.stringify(text)).toBe(n);
  });

  it('adding blank lines or comment lines never changes the code count', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('const a = 1;', 'x();', '.c { }', '}'), { maxLength: 8 }), fc.array(fc.constantFrom('', '   ', '// note', '/* note */'), { maxLength: 8 }), (code, noise) => {
        const mixed = code.flatMap((l, i) => [l, noise[i] ?? '']).join('\n');
        expect(codeLines(mixed)).toBe(code.length);
      }),
    );
  });
});

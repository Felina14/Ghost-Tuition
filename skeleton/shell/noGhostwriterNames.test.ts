import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Ordered steps, the stroke guide and the beat are generic (app-ghostwriter task 6.7). A scan of the Skeleton's own code and styles (not its tests),
// comments included, finds no App name, no word of its lesson, and no Tamil outside the places that exist for fonts and speech language names.
const root = new URL('../', import.meta.url).pathname;
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.(ts|css)$/.test(n) && !/\.test\.ts$/.test(n) ? [join(dir, n)] : []));
const NAMES = /ghost\s*-?writer|ghostwriter|\bamma\b|\bappa\b/i;
const TAMIL = /tamil|[\u0B80-\u0BFF]/i;
/** Where Tamil belongs: the font stack and its CSS, the style guide's type samples, and the language names of the talk control and the limits. */
const TAMIL_OK = ['ui/fonts.ts', 'ui/tokens.css', 'shell/styleguide.ts', 'transcript/talkControl.ts', 'constants.ts', 'avatar/base.css'];

describe('the Skeleton names no writing App and none of its words', () => {
  const files = walk(root);
  const rel = (f: string): string => f.slice(root.length);

  it('finds no App name or lesson word in any source or style file, comments included', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((f) => NAMES.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([]);
  });

  it('finds Tamil only in the files that exist for fonts and language names', () => {
    expect(files.filter((f) => TAMIL.test(readFileSync(f, 'utf8')) && !TAMIL_OK.includes(rel(f))).map(rel)).toEqual([]);
  });

  it('the scans fire on a name, a lesson word and Tamil script', () => {
    expect(NAMES.test('// Ghost Writer')).toBe(true);
    expect(NAMES.test('const w = "amma";')).toBe(true);
    expect(NAMES.test('const w = "gamma appalling";')).toBe(false);
    expect(TAMIL.test('const w = "அம்மா";')).toBe(true);
    expect(TAMIL.test('const w = "Tamil";')).toBe(true);
    expect(TAMIL.test('const w = "Hindi";')).toBe(false);
  });
});

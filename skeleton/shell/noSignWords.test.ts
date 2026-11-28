import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// SP6: the additions for several takes, notes and prompts are generic. A scan of the Skeleton's own code (not its tests) finds no app or sign-language name.
const root = new URL('../', import.meta.url).pathname;
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.(ts|css)$/.test(n) && !/\.test\.ts$/.test(n) ? [join(dir, n)] : []));
const NAMES = /\b(ASL|American Sign Language|Bones Sign|sign language|Deaf|apps\/sign|app-sign|abacus|soroban)\b/i;

describe('the Skeleton names no app and no sign language', () => {
  it('finds none in any source or style file', () => {
    const files = walk(root);
    expect(files.length).toBeGreaterThan(50);
    const hits = files.filter((f) => NAMES.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    expect(hits.map((f) => f.slice(root.length))).toEqual([]);
  });

  it('the scan fires on a name in code', () => {
    expect(NAMES.test('const x = "ASL";')).toBe(true);
    expect(NAMES.test('const x = "a movement";')).toBe(false);
  });
});

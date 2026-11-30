// camera-mirror-fix, task 1.4 (P-M6, defect 1.3): the x flip for a landmark, band or rod has one home, `skeleton/tracker/convention.ts`.
// Was an expected failure until task 4.1 (`tracker/mirror.ts` and `zones/guide.ts` flipped on their own); a normal test now.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sources(path);
    return /\.(ts|css)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}
const FLIPS = [/\b1\s*-\s*(?:p|pt|lm|point|landmark)\.x\b/, /\[\s*1\s*-\s*hi\s*,\s*1\s*-\s*lo\s*\]/, /scaleX\(\s*-1\s*\)/];

describe('camera-mirror-fix: one flip point', () => {
  // repro of (fixed by task 4.1) camera-mirror-fix 1.3 (P-M6)
  it('no source outside convention.ts flips x for a landmark or a band, and scaleX(-1) is only in the preview CSS rule', () => {
    const found: string[] = [];
    for (const file of [...sources(join(root, 'skeleton')), ...sources(join(root, 'apps'))]) {
      if (file.endsWith('tracker/convention.ts') || file.endsWith('ui/components.css')) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return; // comments may describe the old flip
        if (FLIPS.some((re) => re.test(line))) found.push(`${file.slice(root.length + 1)}:${i + 1}: ${t}`);
      });
    }
    expect(found).toEqual([]);
  });
});

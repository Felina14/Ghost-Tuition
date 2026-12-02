import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Removes comments so a word in a comment does not count. Strings are kept. */
const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the run rules are pure (R18, Req 3.1)', () => {
  const dir = join(process.cwd(), 'apps/run/game');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

  it('scans the rule files', () => {
    expect(files).toEqual(expect.arrayContaining(['constants.ts', 'levels.ts', 'rng.ts', 'spawn.ts', 'step.ts', 'types.ts']));
  });

  it('uses no clock, no Math.random, no DOM, no window and no canvas', () => {
    for (const f of files) {
      expect(code(readFileSync(join(dir, f), 'utf8')), f).not.toMatch(/\bDate\b|Math\s*\.\s*random|\bdocument\b|\bwindow\b|\bnavigator\b|\bperformance\b|getContext|\bcanvas\b|requestAnimationFrame|setTimeout|setInterval|crypto\b/i);
    }
  });

  it('imports nothing from the skeleton, the picture, the sticker or the sound code (hits never depend on pixels, Req 3.10)', () => {
    for (const f of files) {
      const imports = [...code(readFileSync(join(dir, f), 'utf8')).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
      for (const spec of imports) expect(spec, `${f}: ${spec}`).toMatch(/^\.\/[a-z]+$/);
    }
  });

  it('the detector would catch a forbidden use (self-check)', () => {
    expect(code('const t = Date.now(); // Date in a comment')).toMatch(/Date/);
    expect(code('// Math.random in a comment\n/* window */ const x = 1;')).not.toMatch(/Math|window/);
  });
});

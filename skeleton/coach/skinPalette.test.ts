import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = import.meta.dirname;
const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

describe('coach skins take their palette from the tokens (visual-design Req 1.5, 8.4)', () => {
  it('finds the skin sources', () => {
    expect(sources).toEqual(expect.arrayContaining(['bones.ts', 'ghost.ts', 'skin.ts', 'skins.ts']));
  });

  for (const file of sources) {
    it(`${file} has no literal colour: it draws with the CoachTokens it is given`, () => {
      const code = readFileSync(join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(code).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    });
  }

  it('the only literal colours in the avatar renderer are the token defaults, which a test keeps equal to tokens.css', () => {
    const code = readFileSync(join(dir, '../avatar/renderer.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const outside = code.replace(/export const DEFAULT_COLORS[\s\S]*?\n};/, '');
    expect(outside).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(outside).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
  });
});

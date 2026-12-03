import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTokens } from '../../tests/fixtures/contrast';

const root = new URL('../', import.meta.url).pathname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokensCss = strip(readFileSync(join(root, 'ui/tokens.css'), 'utf8'));
const baseCss = strip(readFileSync(join(root, 'avatar/base.css'), 'utf8'));

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith('.css') ? [p] : [];
  });
}

/** The text of the `@media (...) { ... }` blocks whose query starts with `query`, found by brace matching. */
function mediaBlocks(css: string, query: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(`@media (${query})`, from);
    if (at < 0) return out;
    const open = css.indexOf('{', at);
    let depth = 0;
    let i = open;
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++;
      if (css[i] === '}' && --depth === 0) break;
    }
    out.push(css.slice(open + 1, i));
    from = i;
  }
}

const withoutBlocks = (css: string, blocks: readonly string[]): string => blocks.reduce((acc, b) => acc.replace(b, ''), css);

describe('reduced motion (Req 6.3 to 6.5)', () => {
  it('the motion token is 1 by default and 0 under prefers-reduced-motion: reduce', () => {
    expect(parseTokens(tokensCss).get('--bones-motion-ok')).toBe('1');
    const reduced = mediaBlocks(tokensCss, 'prefers-reduced-motion: reduce').join('');
    expect(reduced).toMatch(/--bones-motion-ok:\s*0/);
  });

  it('the reduce block turns animation and transition off for every element and keeps the success glow steady', () => {
    const reduced = mediaBlocks(baseCss, 'prefers-reduced-motion: reduce').join('\n');
    expect(reduced).toMatch(/\*[\s\S]*animation:\s*none\s*!important/);
    expect(reduced).toMatch(/\*[\s\S]*transition:\s*none\s*!important/);
    expect(reduced).toMatch(/\.bones-glow-success[\s\S]*box-shadow:\s*var\(--bones-glow-success\)/);
  });

  it('every @keyframes is used only inside a no-preference block, and no animation shorthand sits outside one', () => {
    for (const file of cssFiles(root)) {
      const css = strip(readFileSync(file, 'utf8'));
      const allowed = mediaBlocks(css, 'prefers-reduced-motion: no-preference');
      const outside = withoutBlocks(css, allowed);
      const reducedBlocks = mediaBlocks(outside, 'prefers-reduced-motion: reduce');
      const rest = withoutBlocks(outside, reducedBlocks);
      const keyframesRemoved = rest.replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
      expect(keyframesRemoved, file).not.toMatch(/animation(-name)?\s*:\s*(?!none)/);
    }
  });
});

describe('focus (Req 4.4, 4.5)', () => {
  it('has a 3px :focus-visible outline using the focus tokens, and never removes an outline', () => {
    expect(baseCss).toMatch(/:focus-visible\s*\{[^}]*outline:\s*var\(--bones-focus-width\)\s+solid\s+var\(--bones-focus-color\)/);
    expect(parseTokens(tokensCss).get('--bones-focus-width')).toBe('3px');
    expect(parseTokens(tokensCss).get('--bones-focus-offset')).toBe('3px');
    for (const file of cssFiles(root)) expect(strip(readFileSync(file, 'utf8')), file).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });
});

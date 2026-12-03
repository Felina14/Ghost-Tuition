import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrast, luminance, parseTokens } from './fixtures/contrast';

const tokens = parseTokens(readFileSync(new URL('../skeleton/ui/tokens.css', import.meta.url), 'utf8'));
const theme = readFileSync(new URL('../.kiro/steering/theme.md', import.meta.url), 'utf8');

const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => `#${n.toString(16).padStart(6, '0')}`);

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('P2: is symmetric, between 1 and 21, and 1 for equal colours', () => {
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        expect(contrast(a, b)).toBeCloseTo(contrast(b, a), 10);
        expect(contrast(a, b)).toBeGreaterThanOrEqual(1);
        expect(contrast(a, b)).toBeLessThanOrEqual(21.0000001);
        expect(contrast(a, a)).toBeCloseTo(1, 10);
        expect(luminance(a)).toBeGreaterThanOrEqual(0);
        expect(luminance(a)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('rejects colours that are not #rrggbb', () => {
    expect(() => luminance('red')).toThrow();
  });
});

describe('parseTokens', () => {
  it('ignores comments, resolves var() aliases and keeps the first declaration', () => {
    const m = parseTokens('/* --x: #000000; */ :root { --a: #111111; --b: var(--a); --c: var(--b); } @media (x) { :root { --a: #222222; } }');
    expect(m.get('--a')).toBe('#111111');
    expect(m.get('--b')).toBe('#111111');
    expect(m.get('--c')).toBe('#111111');
    expect(m.has('--x')).toBe(false);
  });
});

/** Theme_Spec names that differ from the CSS names once `--bones-` is added. */
const CSS_NAME: Record<string, string> = { 'bg-night': 'bg', 'bg-night-2': 'bg-2', 'bg-panel': 'surface', 'accent-learner': 'accent', 'focus-ring': 'focus-color' };
const cssName = (themeName: string): string => `--bones-${CSS_NAME[themeName] ?? themeName}`;

describe('P3: the Theme_Spec Token_Table matches tokens.css', () => {
  const rows = [...theme.matchAll(/^\| `--([\w-]+)` \| `(#[0-9a-f]{6})` \| [^|]* \| ([^|]+) \|$/gim)].map((m) => ({ name: m[1] as string, value: m[2] as string, ratios: (m[3] as string).trim() }));

  it('finds the colour rows', () => {
    expect(rows.length).toBeGreaterThanOrEqual(10);
  });

  for (const row of rows) {
    it(`${row.name}: value and printed contrast`, () => {
      const value = tokens.get(cssName(row.name));
      expect(value, cssName(row.name)).toBe(row.value);
      const bg = tokens.get('--bones-bg') as string;
      const panel = tokens.get('--bones-surface') as string;
      const pair = /^([\d.]+) \/ ([\d.]+)$/.exec(row.ratios);
      if (pair) {
        expect(contrast(row.value, bg).toFixed(1)).toBe(pair[1]);
        expect(contrast(row.value, panel).toFixed(1)).toBe(pair[2]);
        return;
      }
      const on = /^([\d.]+) on (\w+)$/.exec(row.ratios);
      if (on) {
        const fill = tokens.get(on[2] === 'amber' ? '--bones-accent-warm' : '--bones-accent') as string;
        expect(contrast(row.value, fill).toFixed(1)).toBe(on[1]);
        return;
      }
      expect(row.ratios).toBe('n/a');
    });
  }

  it('the non-colour rows (radius, spacing, glow, shadow) match tokens.css', () => {
    expect(theme).toContain('`16px` / `20px` / `24px`');
    expect([tokens.get('--bones-radius-sm'), tokens.get('--bones-radius-md'), tokens.get('--bones-radius-lg')]).toEqual(['16px', '20px', '24px']);
    expect(theme).toContain('`4, 8, 16, 24, 40, 64px`');
    expect(tokens.get('--bones-glow-success')).toBe('0 0 12px 2px rgb(94 234 212 / 0.55)');
    expect(tokens.get('--bones-glow-bone')).toBe('0 0 10px rgb(244 239 228 / 0.35)');
    expect(tokens.get('--bones-shadow-soft')).toBe('0 8px 24px rgb(0 0 0 / 0.35)');
  });
});

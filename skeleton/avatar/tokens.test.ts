import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLOW_BLUR_PX, SUCCESS_GLOW_MS } from '../constants';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');
const tokensCss = read('./tokens.css');
const baseCss = read('./base.css');

function tokens(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--bones-[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1] as string, (m[2] as string).trim());
  return out;
}
const t = tokens(tokensCss);

/** WCAG 2.x relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const n = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!n) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi as number) + 0.05) / ((lo as number) + 0.05);
}

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
});

describe('design tokens', () => {
  it('defines the required tokens', () => {
    for (const name of ['--bones-bg', '--bones-bone', '--bones-accent', '--bones-glow', '--bones-space-1', '--bones-space-4', '--bones-focus-color', '--bones-focus-width']) {
      expect(t.has(name), name).toBe(true);
    }
  });

  it('uses a dark, slightly blue/violet near-black background and a bone-white skeleton', () => {
    const bg = t.get('--bones-bg') as string;
    expect(luminance(bg)).toBeLessThan(0.02);
    const n = parseInt(bg.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
    expect(luminance(t.get('--bones-bone') as string)).toBeGreaterThan(0.7);
  });

  it('keeps glow values in step with the named constants', () => {
    expect(t.get('--bones-glow-blur')).toBe(`${GLOW_BLUR_PX}px`);
    expect(t.get('--bones-glow-duration')).toBe(`${SUCCESS_GLOW_MS}ms`);
  });

  it('documents that apps may override only the decorative accents', () => {
    expect(tokensCss).toMatch(/ONLY the decorative accents/);
    expect([...t.keys()].filter((k) => k.startsWith('--bones-decor-'))).toEqual(['--bones-decor-1', '--bones-decor-2']);
  });
});

describe('WCAG AA contrast (4.5:1) of every text and label token against the backgrounds', () => {
  const textTokens = [...t.keys()].filter((k) => k === '--bones-accent' || k.startsWith('--bones-text') || k.startsWith('--bones-label-') || k === '--bones-bone' || k.startsWith('--bones-decor-'));
  const backgrounds = ['--bones-bg', '--bones-surface'];

  it('covers a meaningful set of tokens', () => {
    expect(textTokens.length).toBeGreaterThanOrEqual(10);
  });

  for (const name of textTokens) {
    for (const bgName of backgrounds) {
      it(`${name} on ${bgName}`, () => {
        const ratio = contrast(t.get(name) as string, t.get(bgName) as string);
        expect(ratio, `${name} on ${bgName} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('the focus outline is clearly visible (at least 3:1) on both backgrounds', () => {
    for (const bgName of backgrounds) expect(contrast(t.get('--bones-focus-color') as string, t.get(bgName) as string)).toBeGreaterThanOrEqual(3);
  });
});

describe('base styles (14.4)', () => {
  const code = baseCss.replace(/\/\*[\s\S]*?\*\//g, '');

  it('has a :focus-visible rule with a visible outline and never removes outlines', () => {
    expect(code).toMatch(/:focus-visible\s*\{[^}]*outline:\s*var\(--bones-focus-width\)\s+solid\s+var\(--bones-focus-color\)/);
    expect(code).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('styles buttons, inputs and selects', () => {
    expect(code).toMatch(/button,\s*input,\s*select/);
    expect(code).toMatch(/min-height:\s*var\(--bones-control-height\)/);
  });

  it('respects reduced motion', () => {
    expect(code).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });

  it('uses only tokens that tokens.css defines', () => {
    const used = [...code.matchAll(/var\((--bones-[\w-]+)\)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(5);
    for (const name of used) expect(t.has(name), name).toBe(true);
  });

  it('button and input text meets AA on the surface they sit on', () => {
    expect(contrast(t.get('--bones-text') as string, t.get('--bones-surface') as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.get('--bones-text-muted') as string, t.get('--bones-surface') as string)).toBeGreaterThanOrEqual(4.5);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUBBLE_FONT_SCALE, GLOW_BLUR_PX, SUCCESS_GLOW_MS } from '../constants';
import { DEFAULT_COLORS } from '../avatar/renderer';
import { contrast, luminance, parseTokens } from '../../tests/fixtures/contrast';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');
const tokensCss = read('./tokens.css');
const baseCss = read('../avatar/base.css');
const t = parseTokens(tokensCss);

describe('design tokens', () => {
  it('defines the required tokens', () => {
    const required = ['--bones-bg', '--bones-bg-2', '--bones-surface', '--bones-bone', '--bones-text', '--bones-text-muted', '--bones-accent', '--bones-accent-warm', '--bones-on-warm', '--bones-on-learner', '--bones-danger', '--bones-glow', '--bones-glow-success', '--bones-glow-bone', '--bones-focus-color', '--bones-focus-width', '--bones-focus-offset', '--bones-radius-sm', '--bones-radius-md', '--bones-radius-lg', '--bones-radius-pill', '--bones-shadow-soft', '--bones-border-control', '--bones-font-display', '--bones-font-body', '--bones-motion-ok', '--bones-backdrop', '--bones-wood-light', '--bones-wood-dark', '--bones-board-dark', '--bones-brass', '--bones-pumpkin', '--bones-counter-hi', '--bones-chrome-h'];
    for (let i = 1; i <= 6; i++) required.push(`--bones-space-${i}`);
    for (const name of required) {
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

  it('keeps the instruction bubble size in step with BUBBLE_FONT_SCALE, and larger than the body text (first-run-fixes 5.5)', () => {
    expect(t.get('--bones-font-size-bubble')).toBe(`${BUBBLE_FONT_SCALE}rem`);
    expect(BUBBLE_FONT_SCALE).toBeGreaterThanOrEqual(1.25);
  });

  it('documents that apps may override only the decorative accents', () => {
    expect(tokensCss).toMatch(/ONLY the decorative accents/);
    expect([...t.keys()].filter((k) => k.startsWith('--bones-decor-'))).toEqual(['--bones-decor-1', '--bones-decor-2']);
  });

  it('uses the Theme_Spec scales for spacing, radius and focus', () => {
    expect([1, 2, 3, 4, 5, 6].map((i) => t.get(`--bones-space-${i}`))).toEqual(['4px', '8px', '16px', '24px', '40px', '64px']);
    expect([t.get('--bones-radius-sm'), t.get('--bones-radius-md'), t.get('--bones-radius-lg'), t.get('--bones-radius-pill')]).toEqual(['16px', '20px', '24px', '999px']);
    expect(t.get('--bones-focus-width')).toBe('3px');
    expect(t.get('--bones-focus-offset')).toBe('3px');
    expect(t.get('--bones-radius')).toBe('16px');
    expect(t.get('--bones-label-mistake')).toBe(t.get('--bones-danger'));
    expect(t.get('--bones-text')).toBe(t.get('--bones-bone'));
  });

  it('keeps the glow radius at 12px or less', () => {
    for (const name of ['--bones-glow-success', '--bones-glow-bone']) {
      const blur = Number(/^0 0 (\d+)px/.exec(t.get(name) as string)?.[1]);
      expect(blur, name).toBeLessThanOrEqual(12);
    }
  });

  it('draws at most 60 stars, each at opacity 0.5 or less', () => {
    const stars = [...(tokensCss.match(/--bones-stars:[\s\S]*?;/)?.[0] ?? '').matchAll(/radial-gradient\([^)]*rgb\(244 239 228 \/ ([\d.]+)\)/g)];
    expect(stars.length).toBeGreaterThan(0);
    expect(stars.length).toBeLessThanOrEqual(60);
    for (const m of stars) expect(Number(m[1])).toBeLessThanOrEqual(0.5);
  });

  it('the canvas fallback colours match the tokens', () => {
    expect(DEFAULT_COLORS).toMatchObject({ bone: t.get('--bones-bone'), accent: t.get('--bones-accent'), text: t.get('--bones-text'), surface: t.get('--bones-surface'), mistake: t.get('--bones-danger'), success: t.get('--bones-label-success'), paused: t.get('--bones-label-paused'), uncertain: t.get('--bones-label-uncertain') });
  });
});

describe('WCAG AA contrast (4.5:1) of every text and label token against the backgrounds', () => {
  const textTokens = [...t.keys()].filter((k) => k === '--bones-accent' || k === '--bones-accent-warm' || k === '--bones-danger' || k.startsWith('--bones-text') || k.startsWith('--bones-label-') || k === '--bones-bone' || k.startsWith('--bones-decor-'));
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

  it('the focus outline and control borders are at least 3:1 on both backgrounds', () => {
    for (const bgName of backgrounds) {
      expect(contrast(t.get('--bones-focus-color') as string, t.get(bgName) as string)).toBeGreaterThanOrEqual(3);
      expect(contrast(t.get('--bones-border-control') as string, t.get(bgName) as string)).toBeGreaterThanOrEqual(3);
    }
  });

  it('text on the amber and mint fills is at least 4.5:1', () => {
    expect(contrast(t.get('--bones-on-warm') as string, t.get('--bones-accent-warm') as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.get('--bones-on-learner') as string, t.get('--bones-accent') as string)).toBeGreaterThanOrEqual(4.5);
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

describe('immersive-ui decoration tokens (task 1.2)', () => {
  it('defines only the decoration tokens of the design, as aliases or mixes of existing tokens', () => {
    for (const name of ['--bones-moon', '--bones-flame', '--bones-hill-1', '--bones-hill-2', '--bones-scrim']) expect(t.has(name) || tokensCss.includes(`${name}:`), name).toBe(true);
    expect(t.get('--bones-moon')).toBe(t.get('--bones-bone'));
    expect(t.get('--bones-flame')).toBe(t.get('--bones-accent-warm'));
    expect(tokensCss).toMatch(/--bones-hill-1:\s*color-mix\(in srgb, var\(--bones-bg-2\)[^;]*var\(--bones-bg\)\)/);
    expect(tokensCss).toMatch(/--bones-hill-2:\s*color-mix\(in srgb, var\(--bones-bg-2\)[^;]*var\(--bones-bg\)\)/);
  });

  it('leaves the existing token values and fonts unchanged', () => {
    expect(t.get('--bones-bg')).toBe('#0d0b1e');
    expect(t.get('--bones-surface')).toBe('#1a1633');
    expect(t.get('--bones-bone')).toBe('#f4efe4');
    expect(t.get('--bones-accent')).toBe('#5eead4');
    expect(t.get('--bones-accent-warm')).toBe('#ffa94d');
    expect(tokensCss).toContain("--bones-font-display: 'Baloo Thambi 2', 'Noto Sans Tamil', system-ui, sans-serif;");
    expect(tokensCss).toContain("--bones-font-body: 'Noto Sans', 'Noto Sans Tamil', system-ui, sans-serif;");
  });

  it('the scrim is the page background colour at 78%, and text on it is at least 4.5:1 even over the brightest scene colour (the moon)', () => {
    const m = /--bones-scrim:\s*rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(tokensCss);
    expect(m).not.toBeNull();
    const [r, g, b] = [Number(m![1]), Number(m![2]), Number(m![3])];
    const alpha = Number(m![4]);
    const hex = (n: number): string => Math.round(n).toString(16).padStart(2, '0');
    const bg = t.get('--bones-bg') as string;
    expect(`#${hex(r)}${hex(g)}${hex(b)}`).toBe(bg);
    const moon = t.get('--bones-moon') as string;
    const over = (c: number, i: number): number => alpha * c + (1 - alpha) * parseInt(moon.slice(1 + i * 2, 3 + i * 2), 16);
    const composite = `#${hex(over(r, 0))}${hex(over(g, 1))}${hex(over(b, 2))}`;
    for (const name of ['--bones-bone', '--bones-text', '--bones-text-muted', '--bones-accent', '--bones-accent-warm']) {
      const ratio = contrast(t.get(name) as string, composite);
      expect(ratio, `${name} on the scrim over the moon is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

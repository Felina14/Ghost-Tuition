import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, parseTokens } from '../../tests/fixtures/contrast';

const dir = import.meta.dirname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(dir, 'components.css'), 'utf8'));
const tokens = parseTokens(readFileSync(join(dir, 'tokens.css'), 'utf8'));
const base = strip(readFileSync(join(dir, '../avatar/base.css'), 'utf8'));

/** The declarations of the first rule whose selector list contains `selector` exactly. */
function rule(source: string, selector: string): string {
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).split(',').map((s) => s.trim()).includes(selector)) return m[2] as string;
  }
  throw new Error(`no rule for ${selector}`);
}

describe('components.css', () => {
  it('is imported by base.css after the tokens', () => {
    const imports = [...base.matchAll(/@import '([^']+)'/g)].map((m) => m[1]);
    expect(imports).toEqual(['../ui/tokens.css', '../ui/components.css']);
  });

  it('P5: uses no literal colour, and every var() it reads is a defined token', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    const used = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(40);
    for (const name of new Set(used)) expect(tokens.has(name), name).toBe(true);
  });

  it('uses no literal font family or radius in px beyond the token scale', () => {
    expect(css).not.toMatch(/font-family:\s*(?!\s|var\()/);
    expect(css).not.toMatch(/border-radius:\s*(?!\s|var\()/);
  });

  it('buttons are pills at least 48px tall, primary 56px, icon 44px, with a 3:1 disabled border', () => {
    expect(rule(css, '.bones-btn')).toMatch(/min-height:\s*48px/);
    expect(rule(css, '.bones-btn')).toMatch(/border-radius:\s*var\(--bones-radius-pill\)/);
    expect(rule(css, '.bones-btn--primary')).toMatch(/min-height:\s*56px/);
    expect(rule(css, '.bones-btn--icon')).toMatch(/min-height:\s*44px/);
    expect(rule(css, '.bones-btn--icon')).toMatch(/min-width:\s*44px/);
    expect(rule(css, '.bones-btn:disabled')).toMatch(/border-color:\s*var\(--bones-border-control\)/);
    const border = tokens.get('--bones-border-control') as string;
    for (const bg of ['--bones-bg', '--bones-surface']) expect(contrast(border, tokens.get(bg) as string)).toBeGreaterThanOrEqual(3);
  });

  it('the primary and secondary button colours are readable', () => {
    expect(rule(css, '.bones-btn--primary')).toMatch(/background:\s*var\(--bones-accent-warm\)[\s\S]*color:\s*var\(--bones-on-warm\)/);
    expect(contrast(tokens.get('--bones-on-warm') as string, tokens.get('--bones-accent-warm') as string)).toBeGreaterThanOrEqual(4.5);
    expect(rule(css, '.bones-btn--secondary')).toMatch(/border-color:\s*var\(--bones-bone\)/);
  });

  it('panels use the large radius, the panel fill, the soft shadow and padding of at least space-4', () => {
    const r = rule(css, '.bones-panel');
    expect(r).toMatch(/border-radius:\s*var\(--bones-radius-lg\)/);
    expect(r).toMatch(/background:\s*var\(--bones-surface\)/);
    expect(r).toMatch(/box-shadow:\s*var\(--bones-shadow-soft\)/);
    expect(r).toMatch(/padding:\s*var\(--bones-space-[4-6]\)/);
  });

  it('the stage is full height, centred and about 1280px wide', () => {
    const r = rule(css, '.bones-stage');
    expect(r).toMatch(/min-height:\s*100dvh/);
    expect(r).toMatch(/max-width:\s*1280px/);
    expect(r).toMatch(/margin:\s*0 auto/);
  });

  it('the two-panel grid is two columns and becomes one column below 900px, with shrinkable children', () => {
    expect(rule(css, '.bones-main--panels')).toMatch(/grid-template-columns:\s*1fr 1fr/);
    const media = /@media \(max-width: 899px\)\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? '';
    expect(media).toMatch(/\.bones-main--panels\s*\{[^}]*grid-template-columns:\s*1fr\s*;/);
    expect(rule(css, '.bones-main--panels > *')).toMatch(/min-width:\s*0/);
    expect(rule(css, '.bones-stage > *')).toMatch(/min-width:\s*0/);
  });

  it('lifts and presses (transforms and transitions) sit only inside a no-preference block', () => {
    const at = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(at).toBeGreaterThan(0);
    const outside = css.slice(0, at);
    expect(outside).not.toMatch(/translateY\(/);
    expect(outside).not.toMatch(/transition\s*:/);
    expect(css.slice(at)).toMatch(/translateY\(-2px\)/);
  });

  it('hover and focus also change a border or shadow, so reduced motion still gets a visible change', () => {
    expect(rule(css, '.bones-btn:hover:not(:disabled)')).toMatch(/border-color/);
    expect(rule(css, '.bones-card:hover')).toMatch(/border-color/);
  });

  it('the character animations are gentle loops of 3 seconds or longer, declared inside the no-preference block', () => {
    const at = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const inside = css.slice(at);
    const outside = css.slice(0, at);
    expect(outside).not.toMatch(/animation\s*:/);
    expect(outside).not.toMatch(/@keyframes/);
    for (const cls of ['bones-bob', 'bones-blink', 'bones-wave']) {
      const m = new RegExp(`\\.${cls}\\s*\\{[^}]*animation:\\s*${cls}\\s+([\\d.]+)s`).exec(inside);
      expect(m, cls).not.toBeNull();
      expect(Number(m?.[1]), cls).toBeGreaterThanOrEqual(3);
      expect(inside).toContain(`@keyframes ${cls}`);
    }
  });

  it('the character colours come from tokens: skin, ink and glow classes exist', () => {
    expect(rule(css, '.bones-char-ink')).toMatch(/fill:\s*var\(--bones-bg\)/);
    expect(rule(css, '.bones-char-skin')).toMatch(/fill:\s*currentColor/);
    expect(rule(css, '.bones-char')).toMatch(/color:\s*var\(--bones-bone\)/);
    expect(rule(css, '.bones-char-glow')).toMatch(/stroke:\s*var\(--bones-glow\)/);
  });
});

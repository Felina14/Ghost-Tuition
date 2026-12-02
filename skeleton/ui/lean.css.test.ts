import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AMBIENT_BOB_PERIOD_MS, AMBIENT_BOB_PX, AMBIENT_FOG_PERIOD_MS, AMBIENT_GHOST_SIZE_PX, LEAN_ACTION_ROW_PX, LEAN_BAR_PX, LEAN_PAD_PX, LEAN_PHONE_TEACHER_PX, LEAN_TEACHER_MAX_PX, LEAN_TEACHER_ROW_PX, STAGE_WIDE_MIN_PX, TEACHER_WIDE_FRACTION } from '../constants';
import { parseTokens } from './contrast';

const dir = import.meta.dirname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(dir, 'lean.css'), 'utf8'));
const tokens = parseTokens(readFileSync(join(dir, 'tokens.css'), 'utf8'));

/** The declarations of the first top-level-or-nested rule whose selector list contains `selector` exactly. */
function rule(source: string, selector: string): string {
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).split(',').map((s) => s.trim()).includes(selector)) return m[2] as string;
  }
  throw new Error(`no rule for ${selector}`);
}
const px = (decls: string, prop: string): number => {
  const m = new RegExp(`${prop}:\\s*(\\d+)px`).exec(decls);
  if (!m) throw new Error(`no ${prop}`);
  return Number(m[1]);
};

describe('lean.css (P10, P12, P14)', () => {
  it('fills the viewport and never scrolls the page', () => {
    const lean = rule(css, '.bones-lean');
    expect(lean).toContain('height: 100dvh');
    expect(lean).toMatch(/overflow:\s*hidden/);
    expect(lean).toContain('display: grid');
    expect(lean).toContain('minmax(0, 1fr)');
    expect(rule(css, '.bones-lean-work')).toContain('min-height: 0');
  });

  it('keeps its sizes in step with the constants', () => {
    const lean = rule(css, '.bones-lean');
    expect(px(lean, '--lean-bar')).toBe(LEAN_BAR_PX);
    expect(px(lean, '--lean-action')).toBe(LEAN_ACTION_ROW_PX);
    expect(px(lean, '--lean-teacher-row')).toBe(LEAN_TEACHER_ROW_PX);
    expect(px(lean, '--lean-teacher')).toBe(LEAN_PHONE_TEACHER_PX);
    expect(lean).toContain(`* ${TEACHER_WIDE_FRACTION})`);
    expect(css).toContain(`min(100%, ${LEAN_TEACHER_MAX_PX}px)`);
    expect(css).toContain(`width: ${AMBIENT_GHOST_SIZE_PX}px`);
  });

  it('switches beside/below at STAGE_WIDE_MIN_PX, and the pad is the space-3 token', () => {
    expect(css).toContain(`@media (min-width: ${STAGE_WIDE_MIN_PX}px)`);
    expect(tokens.get('--bones-space-3')).toBe(`${LEAN_PAD_PX}px`);
    expect(rule(css, '.bones-lean')).toContain('var(--bones-space-3)');
  });

  it('uses no literal colour, and every var() it reads is a defined token', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) {
      const name = m[1] as string;
      if (name.startsWith('--lean-') || name === '--bones-lean-camera-w') continue;
      expect(tokens.has(name), name).toBe(true);
    }
  });

  it('has a :focus-visible rule with a real outline', () => {
    const r = rule(css, '.bones-lean :focus-visible');
    expect(r).toContain('outline: var(--bones-focus-width) solid var(--bones-focus-color)');
    expect(css).not.toMatch(/outline:\s*none/);
  });

  it('gives the primary action 56px and every other lean button 44px at least', () => {
    expect(px(rule(css, '.bones-lean-action .bones-btn--primary'), 'min-height')).toBeGreaterThanOrEqual(56);
    expect(px(rule(css, '.bones-lean .bones-btn'), 'min-height')).toBeGreaterThanOrEqual(44);
  });

  it('animates only under no-preference and html[data-motion="on"], with periods of 3 s or more', () => {
    const open = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(open).toBeGreaterThan(-1);
    let depth = 0;
    let end = css.indexOf('{', open);
    for (let i = end; i < css.length; i++) {
      if (css[i] === '{') depth++;
      if (css[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    const gated = css.slice(open, end + 1);
    const outside = css.slice(0, open) + css.slice(end + 1);
    expect(outside.replace(/@media \(prefers-reduced-motion: reduce\)[\s\S]*$/, '')).not.toMatch(/animation\s*:|transition\s*:/);
    for (const m of gated.matchAll(/([^{}]+)\{[^{}]*animation:/g)) expect((m[1] as string).trim().startsWith("html[data-motion='on']")).toBe(true);
    const periods = [...gated.matchAll(/animation:\s*[\w-]+\s+(\d+(?:\.\d+)?)(m?s)/g)].map((m) => Number(m[1]) * (m[2] === 's' ? 1000 : 1));
    expect(periods.length).toBeGreaterThanOrEqual(2);
    for (const p of periods) expect(p).toBeGreaterThanOrEqual(3000);
    expect(periods).toContain(AMBIENT_BOB_PERIOD_MS);
    expect(periods).toContain(AMBIENT_FOG_PERIOD_MS);
  });

  it('stops all ambient and scene animation under prefers-reduced-motion', () => {
    const m = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\}\s*$/.exec(css);
    expect(m).not.toBeNull();
    expect(m?.[1]).toContain('.bones-ambient *');
    expect(m?.[1]).toContain('.bones-scene *');
    expect(m?.[1]).toMatch(/animation:\s*none/);
  });

  it('matches the bob amplitude constant', () => {
    expect(css).toContain(`translateY(-${AMBIENT_BOB_PX}px)`);
  });

  it('is loaded by the app entry', () => {
    expect(readFileSync(join(dir, '../../src/main.ts'), 'utf8')).toContain("skeleton/ui/lean.css");
  });
});

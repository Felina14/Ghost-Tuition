import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = import.meta.dirname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(dir, 'look.css'), 'utf8'));

/** The declarations of the first rule whose selector list contains `selector` exactly. */
function rule(source: string, selector: string): string {
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).split(',').map((s) => s.trim()).includes(selector)) return m[2] as string;
  }
  throw new Error(`no rule for ${selector}`);
}

describe('look.css, the generic Look bar chrome (screens-look P21)', () => {
  it('styles no work object of its own: the board moved to its App with its stylesheet (true-skeleton task 4), and the work view lays its parts into the work slot', () => {
    expect(css).not.toMatch(/\.bones-board\b|\.bones-hand-overlay|\.bones-pop\b|\.bones-spark/);
    expect(rule(css, '.bones-lean--look > .bones-lean-work > .bones-input-host > .bones-work-view')).toMatch(/display:\s*contents/);
  });

  it('has no literal colour: every colour is a token', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });

  it('puts every animation behind the motion gate: no animation or transition outside it (P16, Req 2.18)', () => {
    const gate = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(gate).toBeGreaterThan(-1);
    const outside = css.slice(0, gate);
    expect(outside).not.toMatch(/@keyframes|animation:|transition:/);
    const inside = css.slice(gate);
    for (const m of inside.matchAll(/([^{}]+)\{[^{}]*animation:[^{}]*\}/g)) expect((m[1] as string).trim(), m[1]).toMatch(/^html\[data-motion='on'\]/);
    // The poses have a static form outside the gate, so with motion off they still change at once.
    expect(outside).toMatch(/bones-pose--tilt > svg \{\s*transform: rotate/);
    expect(outside).toMatch(/bones-pose--nod > svg \{\s*transform: translateY/);
  });

  it('keeps every loop or flash slow: a repeating animation lasts 3 s or more, and none repeats faster than three a second', () => {
    for (const m of css.matchAll(/animation:\s*[a-z-]+\s+(\d+)ms[^;]*infinite/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(3000);
    for (const m of css.matchAll(/animation:\s*[a-z-]+\s+(\d+)ms/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(300);
  });

  it('is loaded by the app entry', () => {
    expect(readFileSync(join(dir, '../../src/main.ts'), 'utf8')).toContain('skeleton/ui/look.css');
  });
});

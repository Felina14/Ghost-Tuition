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

describe('look.css, the board host (screens-look P21)', () => {
  const host = rule(css, '.bones-board .bones-board-stack.bones-board-stack--look');

  it('has no border, no panel background and no fixed square around the work object', () => {
    expect(host).toMatch(/border:\s*0/);
    expect(host).toMatch(/background:\s*transparent/);
    expect(host).toMatch(/aspect-ratio:\s*auto/);
    expect(host).toMatch(/box-shadow:\s*none/);
    expect(host).not.toContain('--bones-surface');
    expect(host).not.toContain('--bones-border');
    expect(rule(css, '.bones-board.bones-board--look')).not.toMatch(/border|background/);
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

  it('leaves the label placement to the view: no padding, so each label sits under its own column line', () => {
    expect(rule(css, '.bones-board--look .bones-board-labels')).toMatch(/padding:\s*0/);
  });

  it('is loaded by the app entry', () => {
    expect(readFileSync(join(dir, '../../src/main.ts'), 'utf8')).toContain('skeleton/ui/look.css');
  });
});

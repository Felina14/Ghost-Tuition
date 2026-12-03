import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The board's own stylesheet (moved from the Skeleton's look.css and components.css, true-skeleton task 4): the board host has no grey panel around it,
// every colour is a token, the board's animations sit behind the motion gate, and the App loads it.
const dir = import.meta.dirname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(dir, 'board.css'), 'utf8'));

/** The declarations of the first rule whose selector list contains `selector` exactly. */
function rule(source: string, selector: string): string {
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).split(',').map((s) => s.trim()).includes(selector)) return m[2] as string;
  }
  throw new Error(`no rule for ${selector}`);
}

describe('board.css, the board host (screens-look P21)', () => {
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

  it('puts the banner and its sparks behind the motion gate, and keeps them slow (P16, Req 2.18)', () => {
    for (const m of css.matchAll(/([^{}]+)\{[^{}]*animation:[^{}]*\}/g)) {
      const selector = (m[1] as string).trim();
      if (selector.includes('bones-pop') || selector.includes('bones-spark')) expect(selector, selector).toMatch(/^html\[data-motion='on'\]/);
    }
    for (const m of css.matchAll(/animation:\s*[a-z-]+\s+(\d+)ms/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(300);
  });

  it('leaves the label placement to the view: no padding, so each label sits under its own column line', () => {
    expect(rule(css, '.bones-board--look .bones-board-labels')).toMatch(/padding:\s*0/);
  });

  it('is loaded by the App with its work view', () => {
    expect(readFileSync(join(dir, 'index.ts'), 'utf8')).toContain("import './board.css';");
  });
});

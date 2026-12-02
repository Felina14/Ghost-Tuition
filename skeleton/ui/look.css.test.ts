import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOK_FRAME_THICK_PX } from '../constants';

const dir = import.meta.dirname;
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(dir, 'look.css'), 'utf8'));
const raw = readFileSync(join(dir, 'look.css'), 'utf8');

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

  it('has no animation, so Reduced_Motion has nothing to gate yet', () => {
    expect(css).not.toMatch(/@keyframes|animation:|transition:/);
  });

  it('pads the labels by the frame thickness so each sits under its column line', () => {
    expect(rule(css, '.bones-board--look .bones-board-labels')).toContain(`padding-inline: ${LOOK_FRAME_THICK_PX}px`);
    expect(raw).toContain('LOOK_FRAME_THICK_PX');
  });

  it('is loaded by the app entry', () => {
    expect(readFileSync(join(dir, '../../src/main.ts'), 'utf8')).toContain('skeleton/ui/look.css');
  });
});

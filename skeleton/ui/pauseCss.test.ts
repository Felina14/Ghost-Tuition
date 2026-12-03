import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A pause is never drawn as a mistake (theme.md, "Paused state"; correctness.md). Kept from camera-mirror-fix task 2.5 after lean-skeleton removed the
// camera preview and the tracking-loss banner: the manual pause card is the only pause surface left.

const css = readFileSync(join(import.meta.dirname, 'components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** All declarations of every rule whose selector list contains exactly `selector`. */
function declarations(selector: string): string {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] ?? '').split(',').some((s) => s.trim() === selector)) out.push(m[2] ?? '');
  }
  return out.join('\n');
}

describe('the pause surfaces (CSS)', () => {
  it('the manual pause card never uses the mistake colour', () => {
    for (const selector of ['.bones-overlay', '.bones-overlay-card']) {
      const rule = declarations(selector);
      expect(rule, selector).not.toBe('');
      expect(rule, selector).not.toMatch(/--bones-danger/);
    }
  });

  it('the camera preview and the tracking-loss banner have no styles left (lean-skeleton 6.3)', () => {
    expect(css).not.toMatch(/\.bones-preview\b|\.bones-pause-banner\b|scaleX\(\s*-1\s*\)/);
  });
});

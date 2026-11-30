import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// camera-mirror-fix, task 2.5 (clauses 3.2, 3.7, 3.10): the camera image is mirrored and dimmed by CSS only, and a pause is never drawn as a mistake.
// The behaviour tests for the banner, the manual pause card (focus, Esc, Resume) and `mirrorForPreview` already exist in lessonStage.test.ts, overlay.test.ts,
// banner.test.ts and tracker/mirror.test.ts; this file adds the CSS rules that no test read before.

const css = readFileSync(join(import.meta.dirname, 'components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** All declarations of every rule whose selector list contains exactly `selector` (so `.a, .b { }` counts for `.a`). */
function declarations(selector: string): string {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] ?? '').split(',').some((s) => s.trim() === selector)) out.push(m[2] ?? '');
  }
  return out.join('\n');
}

describe('camera-mirror-fix preservation: the preview and the pause surfaces (CSS)', () => {
  it('the camera image is mirrored by CSS (scaleX(-1)) and dimmed to about 25%', () => {
    const preview = declarations('.bones-preview');
    expect(preview).toMatch(/transform:\s*scaleX\(-1\)/);
    const opacity = Number(/opacity:\s*([\d.]+)/.exec(preview)?.[1]);
    expect(opacity).toBeGreaterThanOrEqual(0.2);
    expect(opacity).toBeLessThanOrEqual(0.3);
    expect(preview).toMatch(/pointer-events:\s*none/);
  });

  it('the mirror is applied to the video only, nowhere else in the stylesheet', () => {
    expect(css.match(/scaleX\(\s*-1\s*\)/g)).toHaveLength(1);
  });

  it('a pause (banner or manual card) never uses the mistake colour', () => {
    for (const selector of ['.bones-pause-banner', '.bones-pause-banner-card', '.bones-overlay', '.bones-overlay-card']) {
      const rule = declarations(selector);
      expect(rule, selector).not.toBe('');
      expect(rule, selector).not.toMatch(/--bones-danger/);
    }
  });

  it('the tracking banner takes no pointer and its height is capped', () => {
    const banner = declarations('.bones-pause-banner');
    expect(banner).toMatch(/pointer-events:\s*none/);
    expect(banner).toMatch(/max-height:/);
  });
});

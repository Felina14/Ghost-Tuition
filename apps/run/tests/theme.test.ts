import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUN_ACCENT_TOKEN, RUN_THEME_CSS } from '../theme';

const dir = join(process.cwd(), 'apps/run');
/** Every `.ts` file under apps/run that is not a test or an SVG scene. The dev-only cut-out check page (`devCheck.ts`) is left out: it is not a learner screen, and its transparency checkerboard needs fixed greys. */
function sources(d = dir): string[] {
  return readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'tests' ? [] : sources(join(d, e.name))) : e.name.endsWith('.ts') && e.name !== 'devCheck.ts' ? [join(d, e.name)] : []));
}

describe('Photo Run theme (task 8.5, Req 5.1)', () => {
  it('uses only shared tokens: no colour, font or shadow of its own', () => {
    expect(RUN_THEME_CSS).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect(RUN_THEME_CSS).toMatch(/var\(--bones-/);
  });

  it('overrides no token, and its one accent is the Skeleton\'s amber', () => {
    expect(RUN_THEME_CSS).not.toMatch(/--bones-[a-z0-9-]+\s*:/);
    expect(RUN_ACCENT_TOKEN).toBe('--bones-accent-warm');
    const accents = [...RUN_THEME_CSS.matchAll(/var\((--bones-accent[a-z-]*)\)/g)].map((m) => m[1]);
    for (const a of accents) expect(a).toBe('--bones-accent-warm');
  });

  it('has no animation, so nothing changes under reduced motion', () => {
    expect(RUN_THEME_CSS).not.toMatch(/@keyframes|animation/);
  });

  it('is scoped to the Photo Run work area', () => {
    for (const rule of RUN_THEME_CSS.split('}').map((r) => r.trim()).filter(Boolean)) expect(rule.startsWith('.run-work'), rule).toBe(true);
  });

  it('is used by the work view', () => {
    expect(readFileSync(join(dir, 'play/work.ts'), 'utf8')).toMatch(/RUN_THEME_CSS/);
  });

  it('no Photo Run style hard-codes a colour (dark background, bone-white and amber come from the tokens)', () => {
    for (const f of sources()) {
      const text = readFileSync(f, 'utf8');
      // Look only inside CSS text: template strings that hold rules.
      const css = [...text.matchAll(/`([^`]*\{[^`]*\}[^`]*)`/g)].map((m) => m[1]).join('\n');
      expect(css, f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    }
  });
});

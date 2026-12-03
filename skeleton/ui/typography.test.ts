// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTokens } from '../../tests/fixtures/contrast';

// theme.md, "Typography": one Google Fonts request in index.html, and the font stacks and base text rules in the Skeleton's CSS.
const html = readFileSync(join(import.meta.dirname, '../../index.html'), 'utf8');
const tokens = parseTokens(readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8'));
const base = readFileSync(join(import.meta.dirname, '../avatar/base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('typography', () => {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  it('index.html makes one stylesheet request for all three families, with display=swap', () => {
    const links = doc.querySelectorAll('link[rel="stylesheet"]');
    expect(links).toHaveLength(1);
    const href = links[0]?.getAttribute('href') ?? '';
    expect(href).toContain('display=swap');
    for (const family of ['Baloo+Thambi+2', 'Noto+Sans:', 'Noto+Sans+Tamil']) expect(href).toContain(`family=${family}`);
  });

  it('index.html has the preconnect links and a readable noscript message', () => {
    for (const href of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) expect(doc.querySelector(`link[rel="preconnect"][href="${href}"]`), href).not.toBeNull();
    expect(doc.querySelector('link[href="https://fonts.gstatic.com"]')?.hasAttribute('crossorigin')).toBe(true);
    expect(html).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  });

  it('the display stack starts with Baloo Thambi 2, the body stack with Noto Sans, Tamil second, system-ui last', () => {
    const display = (tokens.get('--bones-font-display') as string).split(',').map((s) => s.trim().replace(/'/g, ''));
    const body = (tokens.get('--bones-font-body') as string).split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(display).toEqual(['Baloo Thambi 2', 'Noto Sans Tamil', 'system-ui', 'sans-serif']);
    expect(body).toEqual(['Noto Sans', 'Noto Sans Tamil', 'system-ui', 'sans-serif']);
  });

  it('sets body text to 16px with line height 1.5, and Tamil to 1.7 with normal letter-spacing', () => {
    expect(base).toMatch(/body\s*\{[^}]*font-size:\s*16px/);
    expect(base).toMatch(/body\s*\{[^}]*line-height:\s*1\.5/);
    expect(base).toMatch(/:lang\(ta\)\s*\{[^}]*line-height:\s*1\.7[^}]*letter-spacing:\s*normal/);
    expect(base).toMatch(/h1,\s*h2,\s*h3,\s*button\s*\{[^}]*font-family:\s*var\(--bones-font-display\)/);
  });
});

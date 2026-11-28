// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTokens } from './contrast';
import { FONT_PRECONNECTS, FONT_STYLESHEET_URL, injectFonts } from './fonts';

const html = readFileSync(join(import.meta.dirname, '../../index.html'), 'utf8');
const tokens = parseTokens(readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8'));
const base = readFileSync(join(import.meta.dirname, '../avatar/base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('fonts', () => {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  it('index.html links the same stylesheet URL as FONT_STYLESHEET_URL, with display=swap', () => {
    const link = doc.querySelector('link[rel="stylesheet"]');
    expect(link?.getAttribute('href')).toBe(FONT_STYLESHEET_URL);
    expect(FONT_STYLESHEET_URL).toContain('display=swap');
    for (const family of ['Baloo+Thambi+2', 'Noto+Sans:', 'Noto+Sans+Tamil']) expect(FONT_STYLESHEET_URL).toContain(`family=${family}`);
  });

  it('index.html has the preconnect links, one stylesheet request and a readable noscript message', () => {
    for (const p of FONT_PRECONNECTS) expect(doc.querySelector(`link[rel="preconnect"][href="${p.href}"]`), p.href).not.toBeNull();
    expect(doc.querySelector('link[href="https://fonts.gstatic.com"]')?.hasAttribute('crossorigin')).toBe(true);
    expect(doc.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(1);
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

  it('injectFonts adds the links once', () => {
    const d = document.implementation.createHTMLDocument('x');
    injectFonts(d);
    injectFonts(d);
    expect(d.head.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(1);
    expect(d.head.querySelectorAll('link[rel="preconnect"]')).toHaveLength(2);
  });
});

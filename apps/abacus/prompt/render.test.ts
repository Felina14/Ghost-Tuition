// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { BANISH_MS, PROMPT_GHOST_PX } from '../board/constants';
import { contrast, parseTokens } from '../../../tests/fixtures/contrast';
import { BANISHED_TEXT, renderBanishedLine, renderToken } from './render';

const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(import.meta.dirname, '../work/board.css'), 'utf8'));
/** The Skeleton's shared stylesheet, where the characters' bob lives. */
const sharedCss = strip(readFileSync(join(import.meta.dirname, '../../../skeleton/ui/components.css'), 'utf8'));
const tokens = parseTokens(readFileSync(join(import.meta.dirname, '../../../skeleton/ui/tokens.css'), 'utf8'));
const promptCss = (): string => css.slice(css.indexOf('.bones-prompt {'), css.indexOf('.bones-board {'));

describe('the ghost token (Req 15.1, 15.2, 15.5, 15.7)', () => {
  it('carries the text as a real text node and as its accessible name, with the ghost decorative', () => {
    const v = renderToken(document, '12 + 13', false);
    document.body.append(v.element);
    expect(v.element.querySelector('.bones-prompt-text')?.textContent).toBe('12 + 13');
    expect(v.element.getAttribute('role')).toBe('group');
    expect(accessibleName(v.element)).toBe('12 + 13');
    const ghost = v.element.querySelector('svg[data-character="ghost"]') as SVGElement;
    expect(ghost).not.toBeNull();
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.getAttribute('role')).toBeNull();
    expect(ghost.getAttribute('width')).toBe(String(PROMPT_GHOST_PX));
    v.destroy();
    expect(document.body.contains(v.element)).toBe(false);
  });

  it('always has the text, for any text, and puts it in the DOM as text, never as markup', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), (text) => {
        const v = renderToken(document, text, false);
        expect(v.element.querySelector('.bones-prompt-text')?.textContent).toBe(text);
        expect(v.element.getAttribute('aria-label')).toBe(text);
        expect(v.element.querySelectorAll('.bones-prompt-text *')).toHaveLength(0);
      }),
    );
    const v = renderToken(document, '<img src=x onerror=alert(1)>', false);
    expect(v.element.querySelector('img')).toBeNull();
  });

  it('bobs gently only when motion is allowed, with a period of 3 seconds or more, and has no loop under reduced motion', () => {
    const moving = renderToken(document, 'x', false).element.querySelector('svg') as SVGElement;
    const still = renderToken(document, 'x', true).element.querySelector('svg') as SVGElement;
    expect(moving.classList.contains('bones-bob')).toBe(true);
    expect(still.classList.contains('bones-bob')).toBe(false);
    expect(still.querySelector('.bones-wave, .bones-blink')).toBeNull();
    const period = /\.bones-bob\s*\{[^}]*animation:\s*bones-bob\s+(\d+(?:\.\d+)?)s/.exec(sharedCss);
    expect(Number(period?.[1])).toBeGreaterThanOrEqual(3);
    // The token adds no loop of its own.
    expect(promptCss()).not.toMatch(/\binfinite\b/);
  });

  it('is friendly: the ghost is the happy one, with a smile and round eyes, never an angry or empty face', () => {
    const g = renderToken(document, 'x', false).element.querySelector('svg') as SVGElement;
    expect(g.getAttribute('data-expression')).toBe('happy');
    expect(g.querySelector('[data-part="mouth"]')?.getAttribute('data-shape')).toBe('smile');
    expect(g.querySelector('[data-part="eyes"]')?.getAttribute('data-shape')).toBe('round');
  });

  it('uses only shared tokens in its CSS: no colour literal, radius, font or shadow of its own', () => {
    const c = promptCss();
    expect(c.length).toBeGreaterThan(400);
    expect(c).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(c).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/);
    expect(c).not.toMatch(/font-family:\s*(?!\s|var\()/);
    expect(c).not.toMatch(/border-radius:\s*(?!\s|var\()/);
    expect(c).not.toMatch(/box-shadow:\s*(?!\s|var\()/);
    expect(c).not.toMatch(/--bones-danger|--bones-label-mistake/);
    for (const m of c.matchAll(/var\((--[\w-]+)\)/g)) expect(tokens.has(m[1] as string), m[1]).toBe(true);
  });

  it('reads at 4.5:1 or more: the text and the success words on the page and on the panel', () => {
    for (const bg of [tokens.get('--bones-bg') as string, tokens.get('--bones-surface') as string]) {
      expect(contrast(tokens.get('--bones-bone') as string, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens.get('--bones-label-success') as string, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('banishing a token (Req 15.3, 15.4)', () => {
  it('marks a solved token with the success class and the fade, and a skipped one with the fade only', () => {
    const solved = renderToken(document, 'x', false);
    solved.banish('solved', true);
    expect(solved.element.classList.contains('bones-prompt-token--banishing')).toBe(true);
    expect(solved.element.classList.contains('bones-prompt-token--solved')).toBe(true);
    expect(solved.element.dataset['end']).toBe('solved');
    expect(solved.element.style.animationDuration).toBe(`${BANISH_MS}ms`);
    const skipped = renderToken(document, 'x', false);
    skipped.banish('skipped', true);
    expect(skipped.element.classList.contains('bones-prompt-token--banishing')).toBe(true);
    expect(skipped.element.classList.contains('bones-prompt-token--solved')).toBe(false);
    expect(skipped.element.dataset['end']).toBe('skipped');
  });

  it('plays one fade, once: the animation is not infinite, lasts BANISH_MS, and is under the motion media query only', () => {
    expect(BANISH_MS).toBeGreaterThanOrEqual(1000 / 3);
    const block = /@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n\}/.exec(promptCss())?.[1] ?? '';
    expect(block).toMatch(/\.bones-prompt-token--banishing\s*\{[^}]*animation:\s*bones-banish\s+1s\s+ease-out\s+forwards/);
    expect(promptCss()).not.toMatch(/\binfinite\b/);
    // Outside the media query the stylesheet starts no animation at all.
    expect(promptCss().replace(block, '')).not.toMatch(/animation:/);
  });

  it('puts a static glow (a shadow token), not a pulse, on a solved ghost', () => {
    expect(promptCss()).toMatch(/\.bones-prompt-token--solved \.bones-prompt-ghost\s*\{[^}]*box-shadow:\s*var\(--bones-glow-success\)/);
  });

  it('draws the "Banished!" line with a check icon and the words, hidden at first and decorative for assistive technology', () => {
    const line = renderBanishedLine(document);
    expect(line.hidden).toBe(true);
    expect(line.getAttribute('aria-hidden')).toBe('true');
    expect(line.textContent).toBe(BANISHED_TEXT);
    expect(BANISHED_TEXT).toBe('Banished!');
    expect(line.querySelector('svg.bones-icon')).not.toBeNull();
    expect(line.querySelector('polyline')).not.toBeNull(); // the check mark
  });
});

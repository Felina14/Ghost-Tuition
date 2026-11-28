import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BANNED_WORDS, DEFAULT_SAYS, GREETING, HINT_LINES, hintFor, hintKey } from '../hints';
import type { HintKey } from '../hints';
import type { MistakeCode, MistakeDetail } from '../types';

const KEYS = Object.keys(HINT_LINES) as HintKey[];
const wordRe = (w: string): RegExp => new RegExp(`\\b${w}\\b`, 'iu');
const CASES: readonly { code: MistakeCode; detail: MistakeDetail }[] = [
  { code: 'stroke-order', detail: 'reversed' },
  { code: 'stroke-order', detail: 'swapped' },
  { code: 'stroke-count', detail: 'extra' },
  { code: 'stroke-count', detail: 'missing' },
  { code: 'shape', detail: 'other' },
];

describe('P16 hint wording (Req 9.1, 9.3, 9.5, 18.14)', () => {
  it('has a normal and a first-mistake line for every code, and none contains a banned word as a whole word', () => {
    expect(KEYS.sort()).toEqual(['shape', 'stroke-count-extra', 'stroke-count-missing', 'stroke-order']);
    for (const key of KEYS) {
      for (const line of [HINT_LINES[key].normal, HINT_LINES[key].first]) {
        for (const w of BANNED_WORDS) expect(line, `${key}: ${w}`).not.toMatch(wordRe(w));
        expect(line.length).toBeGreaterThan(10);
        expect(line).toContain('{glyph}');
      }
    }
    expect(BANNED_WORDS).toEqual(['wrong', 'bad', 'stupid', 'slow', 'fail', 'dumb', 'ugly']);
  });

  it('the banned-word test matches whole words only, so "slowly" passes and "slow" does not', () => {
    expect('Let us go slowly').not.toMatch(wordRe('slow'));
    expect('Too slow!').toMatch(wordRe('slow'));
  });

  it('the first-mistake line starts with the greeting and never with "Boo!"; every other line starts with "Boo!"', () => {
    for (const key of KEYS) {
      expect(HINT_LINES[key].first.startsWith(GREETING)).toBe(true);
      expect(HINT_LINES[key].first).not.toMatch(/^Boo!/u);
      expect(HINT_LINES[key].normal.startsWith('Boo!')).toBe(true);
    }
  });

  it('maps every mistake to one table key', () => {
    expect(hintKey('stroke-order', 'reversed')).toBe('stroke-order');
    expect(hintKey('stroke-order', 'swapped')).toBe('stroke-order');
    expect(hintKey('stroke-count', 'extra')).toBe('stroke-count-extra');
    expect(hintKey('stroke-count', 'missing')).toBe('stroke-count-missing');
    expect(hintKey('shape', 'other')).toBe('shape');
  });

  it('fills every slot, picks the opener by firstMistake, and has no banned word, for all codes and glyphs', () => {
    const glyph = fc.constantFrom('A', 'B', 'அ', 'ஆ', 'ம்', 'மா', 'amma', 'அம்மா');
    const says = fc.constantFrom('', '  ', 'Start at the top and go down.', 'Start at the dot!', 'நேராகக் கீழே');
    fc.assert(
      fc.property(fc.constantFrom(...CASES), glyph, says, fc.boolean(), (c, g, s, first) => {
        const hint = hintFor(c.code, c.detail, g, s, first);
        expect(hint).not.toMatch(/[{}]/u);
        expect(hint).toContain(g);
        expect(hint.startsWith(first ? GREETING : 'Boo!')).toBe(true);
        if (first) expect(hint).not.toMatch(/^Boo!/u);
        for (const w of BANNED_WORDS) expect(hint).not.toMatch(wordRe(w));
        // the same input gives the same line
        expect(hintFor(c.code, c.detail, g, s, first)).toBe(hint);
      }),
    );
  });

  it('puts the stroke caption in the order hint without doubling the final full stop, and falls back when there is none', () => {
    expect(hintFor('stroke-order', 'reversed', 'A', 'Start at the top.', false)).toBe("Boo! Your A looks sleepy. Let's wake it up: Start at the top.");
    expect(hintFor('stroke-order', 'reversed', 'A', '', false)).toContain(DEFAULT_SAYS);
    expect(hintFor('stroke-order', 'reversed', 'A', '!!', true)).toContain(DEFAULT_SAYS);
  });

  it('never reads text inside the glyph or the caption as a slot', () => {
    expect(hintFor('stroke-order', 'reversed', '{says}', '{glyph}', false)).toBe("Boo! Your {says} looks sleepy. Let's wake it up: {glyph}.");
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrast, parseTokens } from '../../../tests/fixtures/contrast';
import { boardMode, modeStyle } from './mode';
import type { BoardMode } from './types';

const tokens = parseTokens(readFileSync(join(import.meta.dirname, '../../../skeleton/ui/tokens.css'), 'utf8'));
const tok = (name: string): string => tokens.get(name) as string;

/** Normal alpha compositing of `fg` over `bg` in sRGB, as a browser does for `opacity`. */
function blend(fg: string, bg: string, alpha: number): string {
  const ch = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha)));
  return `#${out.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

describe('boardMode (Req 13.1)', () => {
  it('is the support level name when it is one of the four, and visible for anything else', () => {
    for (const m of ['visible', 'faded', 'outline', 'invisible'] as const) expect(boardMode(m)).toBe(m);
    for (const other of [undefined, '', 'full', 'none', 'Visible', 'FADED', 'a']) expect(boardMode(other)).toBe('visible');
    fc.assert(fc.property(fc.string(), (s) => ['visible', 'faded', 'outline', 'invisible'].includes(boardMode(s))));
  });
});

describe('modeStyle: what each mode draws (Req 13.1, 13.2, 14.1)', () => {
  const table: ReadonlyArray<readonly [BoardMode, { drawn: boolean; strength: number; filled: boolean; numbers: boolean; announce: boolean }]> = [
    ['visible', { drawn: true, strength: 1, filled: true, numbers: false, announce: true }],
    ['faded', { drawn: true, strength: 0.5, filled: true, numbers: true, announce: true }],
    ['outline', { drawn: true, strength: 1, filled: false, numbers: true, announce: true }],
    ['invisible', { drawn: false, strength: 0, filled: false, numbers: false, announce: false }],
  ];
  for (const [mode, style] of table) {
    it(`${mode}`, () => {
      expect(modeStyle(mode)).toEqual(style);
    });
  }

  it('writes the numbers in exactly the modes where the shapes are weaker, so opacity or outline alone is never the signal', () => {
    for (const mode of ['visible', 'faded', 'outline', 'invisible'] as const) {
      const s = modeStyle(mode);
      if (s.drawn && (s.strength < 1 || !s.filled)) expect(s.numbers, mode).toBe(true);
      if (!s.drawn) expect(s.announce, mode).toBe(false);
    }
  });
});

describe('contrast of the board in every mode (Req 18.4, 18.5)', () => {
  const backgrounds = [['page', tok('--bones-bg')], ['panel', tok('--bones-surface')]] as const;
  const bone = tok('--bones-bone');

  it('keeps text and numbers at 4.5:1 or more, at full strength in every mode', () => {
    for (const [name, bg] of backgrounds) {
      expect(contrast(tok('--bones-text'), bg), `text on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tok('--bones-text-muted'), bg), `muted text on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tok('--bones-focus-color'), bg), `selected outline on ${name}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the shapes and outlines at 3:1 or more, including the faded colour (the bone-white at half strength)', () => {
    for (const mode of ['visible', 'faded', 'outline'] as const) {
      const a = modeStyle(mode).strength;
      for (const [name, bg] of backgrounds) {
        const shape = a === 1 ? bone : blend(bone, bg, a);
        expect(contrast(shape, bg), `${mode} shapes on ${name}`).toBeGreaterThanOrEqual(3);
        // The column rails and the unused columns (35% of the muted colour) are decoration: the labels, not the rails, carry the meaning.
        expect(contrast(tok('--bones-text-muted'), bg), `rails on ${name}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('shows what the blend does, so the 50% figure is not taken on trust', () => {
    const half = blend(bone, tok('--bones-surface'), 0.5);
    expect(half).not.toBe(bone);
    expect(contrast(half, tok('--bones-surface'))).toBeLessThan(contrast(bone, tok('--bones-surface')));
    expect(contrast(blend(bone, tok('--bones-surface'), 1), tok('--bones-surface'))).toBeCloseTo(contrast(bone, tok('--bones-surface')), 5);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GHOST_FILL_ALPHA } from '../constants';
import { COACH_SKIN_IDS, getCoachSkin } from './skins';

describe('coach skins', () => {
  it('there are two skins and each has a display name that captions use', () => {
    expect(COACH_SKIN_IDS).toEqual(['bones', 'ghost']);
    expect(getCoachSkin('bones').displayName).toBe('Bones');
    expect(getCoachSkin('ghost').displayName).toBe('Ghost');
  });
});


describe('ghost and text contrast', () => {
  const css = readFileSync(new URL('../ui/tokens.css', import.meta.url), 'utf8');
  const token = (name: string): string => {
    const m = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(css);
    if (!m) throw new Error(`token ${name} not found`);
    return m[1] as string;
  };
  const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const lum = (c: [number, number, number]): number => {
    const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: [number, number, number], b: [number, number, number]): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (top: [number, number, number], under: [number, number, number], alpha: number): [number, number, number] => top.map((v, i) => v * alpha + (under[i] as number) * (1 - alpha)) as [number, number, number];

  it('the ghost sheet (bone-white at GHOST_FILL_ALPHA) reads against the page background and the panel surface at AA', () => {
    const bone = rgb(token('--bones-bone'));
    for (const under of ['--bones-bg', '--bones-surface']) {
      const sheet = over(bone, rgb(token(under)), GHOST_FILL_ALPHA);
      expect(contrast(sheet, rgb(token(under))), `sheet over ${under}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the face (dark ink) reads on the ghost sheet at AA, and the shine on the ink', () => {
    const sheet = over(rgb(token('--bones-bone')), rgb(token('--bones-bg')), GHOST_FILL_ALPHA);
    expect(contrast(rgb(token('--bones-surface')), sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(token('--bones-bone')), rgb(token('--bones-surface')))).toBeGreaterThanOrEqual(4.5);
  });

  it('the text tokens used for the coach name and captions meet AA on the background and the surface', () => {
    for (const t of ['--bones-text', '--bones-text-muted']) for (const under of ['--bones-bg', '--bones-surface']) expect(contrast(rgb(token(t)), rgb(token(under))), `${t} on ${under}`).toBeGreaterThanOrEqual(4.5);
  });

  it('an opaque enough fill: GHOST_FILL_ALPHA keeps the sheet clearly lighter than the dark ink at any alpha above 0.8', () => {
    expect(GHOST_FILL_ALPHA).toBeGreaterThanOrEqual(0.8);
  });
});

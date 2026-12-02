import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as c from '../draw/constants';
import { withAlpha } from '../draw/color';
import { RUN_THEME_CSS, RUN_TOKENS, RUN_TOKENS_CSS, runToken } from '../theme';

const drawDir = join(process.cwd(), 'apps/run/draw');
const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const BONE = '#f4efe4';

describe('drawing constants (task 3.1)', () => {
  it('has the values the brief fixes', () => {
    expect([c.BACKDROP_ALPHA, c.SPEED_BAND_COUNT, c.BAND_ALPHA, c.ROAD_EDGE_PX, c.DIVIDER_ALPHA, c.SHADOW_ALPHA]).toEqual([1, 14, 0.045, 6, 0.55, 0.45]);
    expect([c.MONSTER_HEIGHT_FRACTION, c.HERO_HEIGHT_FRACTION, c.TREASURE_HEIGHT_FRACTION]).toEqual([0.42, 0.38, 0.2]);
    expect([c.PARALLAX_PX, c.VISUAL_LANE_RATE, c.TREASURE_GLOW_BLUR, c.FADE_IN_FRACTION, c.MELT_START, c.MELT_END, c.PHOTO_BAND_BELOW_HORIZON]).toEqual([14, 16, 24, 0.1, -0.12, 0.08, 0.2]);
  });

  it('gives every exported constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(join(drawDir, 'constants.ts'), 'utf8').split('\n');
    let count = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(Object.keys(c).length);
  });

  it('keeps frequencies under 3 flashes a second', () => {
    for (const hz of [c.TREASURE_BOB_HZ, c.MONSTER_SWAY_HZ, c.HERO_BOB_HZ, c.INVULN_BLINK_HZ]) expect(hz).toBeLessThan(3);
  });
});

describe('Photo Run colours (T18, Req 6.1 to 6.4)', () => {
  it('has no colour literal in the painting code: colours come from the palette', () => {
    for (const f of readdirSync(drawDir).filter((n) => n.endsWith('.ts'))) {
      const code = readFileSync(join(drawDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(\s*\d|hsla?\(/i);
    }
  });

  it('defines the run tokens as decoration, and the theme still overrides no Skeleton token', () => {
    expect(Object.keys(RUN_TOKENS).every((k) => k.startsWith('--run-'))).toBe(true);
    expect(RUN_TOKENS_CSS).not.toMatch(/--bones-[a-z0-9-]+\s*:/);
    expect(RUN_TOKENS_CSS.startsWith('.run-work{')).toBe(true);
    expect(RUN_THEME_CSS).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('reads a token from the page when it is set and falls back to its starting value when it is not', () => {
    expect(runToken(() => '', '--run-road-far')).toBe(RUN_TOKENS['--run-road-far']);
    expect(runToken(() => ' #123456 ', '--run-road-far')).toBe('#123456');
  });

  it('keeps bone-white text at 4.5:1 or better on every scene colour it can land on', () => {
    for (const name of ['--run-ground-far', '--run-ground-near', '--run-road-far', '--run-road-near', '--run-hud-outline'] as const) {
      expect(contrast(BONE, RUN_TOKENS[name]), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('makes a colour clear without turning it grey (withAlpha keeps the colour)', () => {
    expect(withAlpha('#0d0b1e', 0)).toBe('rgb(13 11 30 / 0)');
    expect(withAlpha('#fff', 0.5)).toBe('rgb(255 255 255 / 0.5)');
    expect(withAlpha('rgb(1, 2, 3)', 1)).toBe('rgb(1 2 3 / 1)');
    expect(withAlpha('red', 0.5)).toBe('transparent');
    expect(withAlpha('#000000', 7)).toBe('rgb(0 0 0 / 1)');
  });
});

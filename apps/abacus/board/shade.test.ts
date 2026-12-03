import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_REST_BRIGHTNESS } from './constants';
import { contrast } from '../../../tests/fixtures/contrast';
import { parseTokens } from '../../../tests/fixtures/contrast';
import { readFileSync } from 'node:fs';
import { parseHex, restShade, shade, toHex, type Rgb } from './shade';

const tokens = parseTokens(readFileSync(new URL('../../../skeleton/ui/tokens.css', import.meta.url), 'utf8'));
const channel = fc.integer({ min: 0, max: 255 });
const rgbArb = fc.tuple(channel, channel, channel) as fc.Arbitrary<Rgb>;

describe('shade (screens-look P8)', () => {
  it('scales every channel by the factor to within rounding (independent reference: v * f)', () => {
    fc.assert(
      fc.property(rgbArb, fc.double({ min: 0, max: 1, noNaN: true }), (rgb, f) => {
        const s = shade(rgb, f);
        for (let i = 0; i < 3; i++) expect(Math.abs((s[i] as number) - (rgb[i] as number) * f)).toBeLessThanOrEqual(0.5 + 1e-9);
      }),
    );
  });

  it('keeps the order of the channels (so the hue stays) and never makes a brighter colour', () => {
    fc.assert(
      fc.property(rgbArb, fc.double({ min: 0, max: 1, noNaN: true }), (rgb, f) => {
        const s = shade(rgb, f);
        for (let i = 0; i < 3; i++) {
          expect(s[i]).toBeLessThanOrEqual(rgb[i] as number);
          for (let j = 0; j < 3; j++) if ((rgb[i] as number) >= (rgb[j] as number)) expect(s[i]).toBeGreaterThanOrEqual(s[j] as number);
        }
      }),
    );
  });

  it('keeps a colourful bead colourful: the amber token at 55% is not grey', () => {
    const amber = parseHex(tokens.get('--bones-accent-warm') as string) as Rgb;
    const rest = restShade(amber);
    expect(rest[0]).not.toBe(rest[1]);
    expect(rest[1]).not.toBe(rest[2]);
    expect(rest[0]).toBeGreaterThan(rest[1]);
    expect(rest[1]).toBeGreaterThan(rest[2]);
    // Brightness is 55% of the active colour (independent reference).
    expect(rest).toEqual([Math.round(amber[0] * 0.55), Math.round(amber[1] * 0.55), Math.round(amber[2] * 0.55)]);
    expect(LOOK_REST_BRIGHTNESS).toBe(0.55);
  });

  it('keeps a resting bead visible: at least 3:1 against the dark board (non-text contrast)', () => {
    const amber = parseHex(tokens.get('--bones-accent-warm') as string) as Rgb;
    const board = tokens.get('--bones-board-dark') as string;
    expect(contrast(toHex(restShade(amber)), board)).toBeGreaterThanOrEqual(3);
  });

  it('parses and prints hex colours', () => {
    expect(parseHex('#ffa94d')).toEqual([255, 169, 77]);
    expect(parseHex('red')).toBeNull();
    fc.assert(
      fc.property(rgbArb, (rgb) => {
        expect(parseHex(toHex(rgb))).toEqual(rgb);
      }),
    );
  });
});

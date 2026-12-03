// The colours of the rib board: P117. The WCAG contrast is computed here from the relative luminance (an independent reference), against the Skeleton's tokens.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BAR_COLOURS, BAR_COUNT, BAR_UNLIT_MIX, LIT_LABEL_COLOUR, NIGHT_COLOUR, UNLIT_LABEL_COLOUR } from '../constants';

const dir = join(import.meta.dirname, '..');
const read = (rel: string): string => readFileSync(join(dir, rel), 'utf8');
const tokens = readFileSync(join(dir, '..', '..', 'skeleton/ui/tokens.css'), 'utf8');

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const lin = (c: number): number => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: Rgb): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** `color-mix(in srgb, colour share%, bg)`: the share of the bar's own colour in the dim shade. */
const mix = (c: Rgb, bg: Rgb, share: number): Rgb => c.map((v, i) => Math.round(v * share + (bg[i] as number) * (1 - share))) as unknown as Rgb;
const hsl = ([r, g, b]: Rgb): { h: number; s: number; l: number } => {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === R ? (((G - B) / d) % 6) * 60 : max === G ? ((B - R) / d + 2) * 60 : ((R - G) / d + 4) * 60;
  return { h: (h + 360) % 360, s, l };
};
const tokenOf = (name: string): string => new RegExp(`--bones-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens)?.[1] ?? '';

const night = rgb(NIGHT_COLOUR);
const indices = fc.integer({ min: 0, max: BAR_COUNT - 1 });

describe('P117: the bar colours', () => {
  it('are eight different warm colours, in the table and in theme.css', () => {
    expect(BAR_COLOURS).toHaveLength(BAR_COUNT);
    expect(new Set(BAR_COLOURS.map((c) => c.toLowerCase())).size).toBe(BAR_COUNT);
    for (const c of BAR_COLOURS) {
      const [r, , b] = rgb(c);
      expect(r, c).toBeGreaterThanOrEqual(b); // warm: red at least as strong as blue
      const hue = hsl(rgb(c)).h; // the warm band: red, orange and amber (0 to 45 degrees), or a rose that wraps below red
      expect(hue <= 45 || hue >= 340, c).toBe(true);
    }
    const css = read('theme.css');
    BAR_COLOURS.forEach((c, i) => expect(new RegExp(`--rib-${i + 1}:\\s*${c};`, 'i').test(css), `--rib-${i + 1}`).toBe(true));
    expect((css.match(/--rib-\d:/g) ?? []).length).toBe(BAR_COUNT);
  });

  it('agree with the Skeleton\'s tokens for the night background and the two label colours', () => {
    expect(NIGHT_COLOUR.toLowerCase()).toBe(tokenOf('bg').toLowerCase());
    expect(LIT_LABEL_COLOUR.toLowerCase()).toBe(tokenOf('on-warm').toLowerCase());
    expect(UNLIT_LABEL_COLOUR.toLowerCase()).toBe(tokenOf('bone').toLowerCase());
  });

  it('keep the number on every bar at 4.5:1 or more, lit and unlit', () => {
    fc.assert(fc.property(indices, (i) => {
      const fill = rgb(BAR_COLOURS[i] as string);
      expect(ratio(rgb(LIT_LABEL_COLOUR), fill), `lit ${i + 1}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(UNLIT_LABEL_COLOUR), mix(fill, night, BAR_UNLIT_MIX)), `unlit ${i + 1}`).toBeGreaterThanOrEqual(4.5);
    }));
  });

  it('keep every bar at 3:1 or more against the night background: the lit fill, and the full-colour edge a dim bar has', () => {
    fc.assert(fc.property(indices, (i) => {
      const fill = rgb(BAR_COLOURS[i] as string);
      expect(ratio(fill, night), `lit fill or edge ${i + 1}`).toBeGreaterThanOrEqual(3);
    }));
    expect(read('work/board.css')).toMatch(/\.rib-fill \{[^}]*stroke: var\(--rib\);[^}]*stroke-width: 2;/);
  });

  it('make a bar that is not lit a dimmer shade of its own colour: same hue (within 20 degrees), less light, never grey', () => {
    fc.assert(fc.property(indices, (i) => {
      const lit = hsl(rgb(BAR_COLOURS[i] as string));
      const dim = hsl(mix(rgb(BAR_COLOURS[i] as string), night, BAR_UNLIT_MIX));
      expect(dim.l).toBeLessThan(lit.l);
      expect(dim.s).toBeGreaterThan(0.15);
      const dh = Math.abs(dim.h - lit.h);
      // Mixing with the blue-tinted night moves the hue a little; 20 degrees keeps it the same colour to the eye.
      expect(Math.min(dh, 360 - dh)).toBeLessThanOrEqual(20);
    }));
  });
});

describe('P117: the stylesheets', () => {
  const theme = read('theme.css');
  const board = read('work/board.css');

  it('theme.css overrides no Skeleton token: it defines only the bar colours', () => {
    expect(theme).not.toMatch(/--bones-[\w-]+\s*:/);
    const declared = [...theme.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    expect(declared.every((n) => /^--rib-[1-8]$/.test(n as string))).toBe(true);
  });

  it('board.css uses the unlit share of the table, hard-codes no colour, and has no grey, panel or border around the board', () => {
    expect(board).toContain(`color-mix(in srgb, var(--rib) ${Math.round(BAR_UNLIT_MIX * 100)}%, var(--bones-bg))`);
    const code = board.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(code).not.toMatch(/\b(?:gr[ae]y|silver|rgba?\(|hsla?\()/i);
    expect(code).not.toMatch(/--bones-(?:surface|border)\b/);
    expect(code).not.toMatch(/(?:^|[;{\s])(?:background|background-color|border)\s*:/);
  });

  it('has a :focus-visible rule for a bar, and none that removes the outline without a replacement', () => {
    expect(board).toMatch(/\.rib-bar:focus-visible/);
    expect(board).toMatch(/outline:\s*3px solid var\(--bones-focus-color\)/);
  });

  it('moves things only inside the motion gate', () => {
    const outside = board.split('@media (prefers-reduced-motion: no-preference)')[0] as string;
    expect(outside).not.toMatch(/animation\s*:|@keyframes|transition\s*:/);
    expect(board).toMatch(/html\[data-motion='on'\] \.rib-board\.rib-celebrate \.rib-fill/);
  });
});

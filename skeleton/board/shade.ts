// A dimmer shade of a colour (Look bar: an inactive part is a dimmer shade of its colour, never grey). Pure.
import { LOOK_REST_BRIGHTNESS } from '../constants';

export type Rgb = readonly [number, number, number];

/** Each channel multiplied by `factor` (0 to 1) and rounded, so the hue stays and only the brightness drops. A multiply, not a CSS filter, because `ctx.filter` is not supported everywhere. */
export function shade(rgb: Rgb, factor: number): Rgb {
  const f = Math.min(1, Math.max(0, factor));
  const ch = (v: number): number => Math.min(255, Math.max(0, Math.round(v * f)));
  return [ch(rgb[0]), ch(rgb[1]), ch(rgb[2])];
}

/** A lighter shade: each channel moved `amount` (0 to 1) of the way to white. For highlights and bevels. */
export function lighten(rgb: Rgb, amount: number): Rgb {
  const a = Math.min(1, Math.max(0, amount));
  const ch = (v: number): number => Math.round(v + (255 - v) * a);
  return [ch(rgb[0]), ch(rgb[1]), ch(rgb[2])];
}

/** The colour of a resting counter: the active colour at `LOOK_REST_BRIGHTNESS`. */
export function restShade(rgb: Rgb): Rgb {
  return shade(rgb, LOOK_REST_BRIGHTNESS);
}

/** `#rrggbb` to channels. Returns null for any other text. */
export function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1] as string, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Channels to `#rrggbb`. */
export function toHex(rgb: Rgb): string {
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

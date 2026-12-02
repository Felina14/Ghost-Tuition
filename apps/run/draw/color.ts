const rgb = (r: number | undefined, g: number | undefined, b: number | undefined, a: number): string => 'rgb(' + [r, g, b].join(' ') + ' / ' + a + ')';

/**
 * The colour with its opacity set to `alpha` (0 to 1), for a gradient that must fade to "transparent background" without going grey.
 * It reads `#rgb`, `#rrggbb` and `rgb(r g b)` or `rgb(r, g, b)`. Any other string gives `transparent`. Pure.
 */
export function withAlpha(color: string, alpha: number): string {
  const a = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0));
  const c = color.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) {
    const [r, g, b] = (m[1] as string).split('').map((d) => parseInt(d + d, 16));
    return rgb(r, g, b, a);
  }
  m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) {
    const n = parseInt(m[1] as string, 16);
    return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255, a);
  }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
  if (m) return rgb(Number(m[1]), Number(m[2]), Number(m[3]), a);
  return 'transparent';
}

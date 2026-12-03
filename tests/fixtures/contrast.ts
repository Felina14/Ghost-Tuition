/** WCAG 2.x colour maths and token parsing, for the tests that check the token table and the colours of the screens (theme.md). Test-only: never shipped. */

const HEX = /^#([0-9a-f]{6})$/i;

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
  const n = HEX.exec(hex)?.[1];
  if (!n) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}

/** WCAG contrast ratio of two `#rrggbb` colours, between 1 and 21. Symmetric. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi as number) + 0.05) / ((lo as number) + 0.05);
}

/**
 * Reads `--name: value;` declarations from CSS text (comments removed). A value of the form
 * `var(--other)` is resolved to the other token's value. Later declarations of the same name in a
 * later rule do not override the first one, so `:root` defaults win over media-query rules.
 */
export function parseTokens(css: string): Map<string, string> {
  const raw = new Map<string, string>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const name = m[1] as string;
    if (!raw.has(name)) raw.set(name, (m[2] as string).replace(/\s+/g, ' ').trim());
  }
  const out = new Map<string, string>();
  for (const [name, value] of raw) {
    let v = value;
    for (let i = 0; i < 8; i++) {
      const alias = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
      if (!alias || !raw.has(alias)) break;
      v = raw.get(alias) as string;
    }
    out.set(name, v);
  }
  return out;
}

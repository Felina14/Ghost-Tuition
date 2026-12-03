// A deterministic check of Punycode labels in a host name (RFC 3492, IDNA A-labels). The URL parser of the JavaScript runtime differs between
// versions on labels such as `xn--` (node 25 rejects it, node 24 accepts it), so the manifest check decides this itself: the same text always
// gives the same verdict (correctness.md).

const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta: number, points: number, first: boolean): number {
  let d = first ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / points);
  let k = 0;
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function digit(c: number): number {
  if (c >= 48 && c <= 57) return c - 22; // 0-9 are 26 to 35
  if (c >= 97 && c <= 122) return c - 97; // a-z are 0 to 25
  if (c >= 65 && c <= 90) return c - 65;
  return -1;
}

/** Decodes the Punycode part of an A-label (the text after `xn--`), or returns null when it is not valid Punycode. Pure. */
export function decodePunycode(input: string): string | null {
  if (!/^[a-z0-9-]*$/i.test(input)) return null;
  const out: number[] = [];
  const cut = input.lastIndexOf('-');
  if (cut > 0) for (let i = 0; i < cut; i++) out.push(input.charCodeAt(i));
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let pos = cut > 0 ? cut + 1 : 0; pos < input.length; ) {
    const old = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (pos >= input.length) return null;
      const d = digit(input.charCodeAt(pos++));
      if (d < 0) return null;
      i += d * w;
      if (i > 0x10ffff * 64) return null; // overflow guard
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (d < t) break;
      w *= BASE - t;
    }
    bias = adapt(i - old, out.length + 1, old === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    if (n > 0x10ffff) return null;
    out.splice(i, 0, n);
    i++;
  }
  return String.fromCodePoint(...out);
}

/**
 * True when every label of the host that starts with `xn--` is a real A-label: it has Punycode after the prefix, the Punycode decodes, and the
 * result is not empty and not plain ASCII (an all-ASCII name is never written as an A-label). Other labels are left to the URL parser.
 */
export function hasValidALabels(hostname: string): boolean {
  for (const label of hostname.toLowerCase().split('.')) {
    if (!label.startsWith('xn--')) continue;
    const decoded = decodePunycode(label.slice(4));
    if (decoded === null || decoded.length === 0 || /^[\x00-\x7f]*$/.test(decoded)) return false;
  }
  return true;
}

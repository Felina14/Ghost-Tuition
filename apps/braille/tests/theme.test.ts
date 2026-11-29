import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// P20: theme.css (Req 13.1, 13.2, 19.21). The scan is one function, so the same checks run on the real file and on bad files made for the test.

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = new Set([...strip(read('../../../skeleton/ui/tokens.css')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] as string));

const COLOUR_NAMES = /\b(?:red|green|blue|white|black|gr[ae]y|yellow|orange|purple|pink|brown|cyan|magenta|silver|gold|teal|navy|lime|maroon|olive|aqua|fuchsia|coral|salmon|violet|indigo|crimson|khaki|plum|tan|beige|ivory|lavender|turquoise)\b/i;
/** The custom properties an App theme may set: only the warm accent. */
const ALLOWED_CUSTOM = new Set(['--bones-accent-warm']);

interface Rule {
  readonly selector: string;
  readonly body: string;
}
const rulesOf = (css: string): Rule[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] as string).trim(), body: (m[2] as string).trim() }));
const declarationsOf = (rules: readonly Rule[]): { prop: string; value: string }[] =>
  rules.flatMap((r) =>
    r.body
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d.length > 0)
      .map((d) => ({ prop: d.slice(0, d.indexOf(':')).trim(), value: d.slice(d.indexOf(':') + 1).trim() })),
  );

/** Everything wrong with a theme, as short names. The real file must give none. */
function scanTheme(raw: string, appId = 'braille'): string[] {
  const css = strip(raw);
  const rules = rulesOf(css);
  const decls = declarationsOf(rules);
  const out: string[] = [];
  if (rules.length === 0) out.push('no rules');
  if (css.includes('@')) out.push('at-rule');
  if (/url\s*\(/.test(css)) out.push('url');
  if (/\b(?:animation|transition|transform)\b/.test(css)) out.push('motion');
  if (/#[0-9a-fA-F]{3,8}\b/.test(css)) out.push('hex colour');
  if (/\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color-mix)\s*\(/i.test(css)) out.push('colour function');
  for (const d of decls) if (!/^--/.test(d.prop) && COLOUR_NAMES.test(d.value)) out.push(`colour name: ${d.prop}`);
  const tokenOnly = /^(?:var\(--[\w-]+\)|0|none|inherit|initial)(?:\s+(?:var\(--[\w-]+\)|0))*$/;
  for (const d of decls) {
    if (/(?:radius|font|shadow)/.test(d.prop) && !tokenOnly.test(d.value)) out.push(`not a token: ${d.prop}`);
    if (d.prop === 'letter-spacing') out.push('letter-spacing');
    if (d.prop.startsWith('--') && !ALLOWED_CUSTOM.has(d.prop)) out.push(`custom property: ${d.prop}`);
  }
  if (/drop-shadow/.test(css)) out.push('drop-shadow');
  for (const name of new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string))) if (!tokens.has(name)) out.push(`unknown token: ${name}`);
  for (const r of rules) for (const sel of r.selector.split(',')) if (!sel.trim().startsWith(`[data-app='${appId}']`)) out.push(`not scoped: ${sel.trim()}`);
  if (/outline\s*:\s*(?:none|0)\b/.test(css)) out.push('outline removed');
  for (const r of rules) if (/::(?:before|after)/.test(r.selector) && !/pointer-events:\s*none/.test(r.body)) out.push('decoration takes the pointer');
  return out;
}

const real = read('../theme.css');

describe('P20 theme.css (Req 13.1, 13.2, 19.21)', () => {
  it('has no fault the scan can find', () => {
    expect(scanTheme(real)).toEqual([]);
  });

  it('defines no colour outside a token, and no letter spacing, font, radius, shadow or line height of its own', () => {
    const css = strip(real);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    expect(css).not.toMatch(/letter-spacing|font-family|font-size|line-height|border-radius|box-shadow/);
  });

  it('reads only tokens the Skeleton defines, and overrides only --bones-accent-warm (here it overrides nothing, so the amber primary button stays)', () => {
    const used = [...strip(real).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(0);
    for (const name of new Set(used)) expect(tokens.has(name), name).toBe(true);
    expect(declarationsOf(rulesOf(strip(real))).filter((d) => d.prop.startsWith('--'))).toEqual([]);
  });

  it('applies only inside this App\'s stage, puts the decoration behind the content, and is static', () => {
    const rules = rulesOf(strip(real));
    for (const r of rules) for (const sel of r.selector.split(',')) expect(sel.trim().startsWith("[data-app='braille']"), sel).toBe(true);
    const deco = rules.find((r) => r.selector.includes('::before'));
    expect(deco?.body).toMatch(/z-index:\s*-1/);
    expect(deco?.body).toMatch(/pointer-events:\s*none/);
    expect(rules.find((r) => r.selector.endsWith('.bones-panel'))?.body).toMatch(/isolation:\s*isolate/);
    expect(real).toContain('currentColor');
    expect(strip(real)).not.toMatch(/animation|transition|transform|@keyframes|@media/);
  });
});

describe('the scan fires on bad themes', () => {
  const scope = "[data-app='braille'] .bones-panel";
  const bad: readonly (readonly [string, string, string])[] = [
    ['a hex colour', `${scope} { background: #ff00aa; }`, 'hex colour'],
    ['a colour function', `${scope} { background: rgb(1 2 3); }`, 'colour function'],
    ['a colour name', `${scope} { color: red; }`, 'colour name'],
    ['a radius in pixels', `${scope} { border-radius: 8px; }`, 'not a token'],
    ['a font family', `${scope} { font-family: Comic Sans MS; }`, 'not a token'],
    ['a shadow', `${scope} { box-shadow: 0 0 4px black; }`, 'not a token'],
    ['letter spacing', `${scope} { letter-spacing: 0.1em; }`, 'letter-spacing'],
    ['a new custom property', `${scope} { --my-colour: var(--bones-bone); }`, 'custom property'],
    ['another token override', `${scope} { --bones-bone: var(--bones-text); }`, 'custom property'],
    ['an unknown token', `${scope} { color: var(--bones-nope); }`, 'unknown token'],
    ['animation', `${scope} { animation: spin 1s; }`, 'motion'],
    ['an at-rule', `@media (min-width: 1px) { ${scope} { color: var(--bones-text); } }`, 'at-rule'],
    ['an image', `${scope} { background: url(x.png); }`, 'url'],
    ['a rule that is not scoped to the App', `.bones-panel { color: var(--bones-text); }`, 'not scoped'],
    ['another App\'s scope', `[data-app='abacus'] .bones-panel { color: var(--bones-text); }`, 'not scoped'],
    ['a removed outline', `${scope} { outline: none; }`, 'outline removed'],
    ['a decoration that takes the pointer', `${scope}::before { content: ''; }`, 'decoration takes the pointer'],
    ['an empty file', '/* nothing */', 'no rules'],
  ];
  it.each(bad)('finds %s', (_name, css, rule) => {
    expect(scanTheme(css).some((x) => x.startsWith(rule))).toBe(true);
  });

  it('allows the warm accent to be overridden, as the one token an App may', () => {
    expect(scanTheme(`${scope} { --bones-accent-warm: var(--bones-decor-2); }`)).toEqual([]);
  });
});

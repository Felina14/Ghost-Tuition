import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// P20: theme.css (app-ghostwriter tasks 10.2, 10.4; Req 12.1 to 12.9). The scan is one function, so the same checks run on the real file and on bad files made for the test.

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = new Set([...strip(read('../../../skeleton/ui/tokens.css')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] as string));

/** Common CSS colour names. A theme that names a colour instead of using a token breaks the shared look. */
const COLOUR_NAMES =
  /\b(?:red|green|blue|white|black|gr[ae]y|yellow|orange|purple|pink|brown|cyan|magenta|silver|gold|teal|navy|lime|maroon|olive|aqua|fuchsia|coral|salmon|violet|indigo|crimson|khaki|plum|tan|beige|ivory|lavender|turquoise|azure|tomato)\b/i;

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
function scanTheme(raw: string, appId = 'ghostwriter'): string[] {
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

describe('P20 theme.css (Req 12.1 to 12.9)', () => {
  it('has no fault the scan can find', () => {
    expect(scanTheme(real)).toEqual([]);
  });

  it('has rules, uses only tokens the Skeleton defines, and reads at least one', () => {
    const used = [...strip(real).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(0);
    for (const name of new Set(used)) expect(tokens.has(name), name).toBe(true);
  });

  it('overrides only --bones-accent-warm: here it overrides nothing, so the Skeleton\'s amber primary button stays', () => {
    expect(declarationsOf(rulesOf(strip(real))).filter((d) => d.prop.startsWith('--'))).toEqual([]);
  });

  it('sets no letter spacing and no font, so the Skeleton\'s font stack and Tamil line height apply', () => {
    expect(strip(real)).not.toMatch(/letter-spacing|font-family|line-height/);
    // The Skeleton gives Tamil text its line height and no letter spacing.
    const base = strip(read('../../../skeleton/avatar/base.css'));
    const tamil = /:lang\(ta\)\s*\{([^}]*)\}/.exec(base)?.[1] ?? '';
    expect(tamil).toMatch(/line-height:\s*1\.7/);
    expect(tamil).toMatch(/letter-spacing:\s*normal/);
  });

  it('applies only inside this App\'s stage, and puts the decoration behind the content', () => {
    const rules = rulesOf(strip(real));
    for (const r of rules) for (const sel of r.selector.split(',')) expect(sel.trim().startsWith("[data-app='ghostwriter']"), sel).toBe(true);
    const deco = rules.find((r) => r.selector.includes('::before'));
    expect(deco?.body).toMatch(/z-index:\s*-1/);
    expect(deco?.body).toMatch(/pointer-events:\s*none/);
    expect(rules.find((r) => r.selector.endsWith('.bones-panel'))?.body).toMatch(/isolation:\s*isolate/);
  });

  it('decorates with token colours and currentColor, and is static', () => {
    expect(real).toContain('currentColor');
    expect(real).toContain('var(--bones-decor-2)');
    expect(strip(real)).not.toMatch(/animation|transition|transform|@keyframes/);
  });
});

describe('the scan fires on bad themes', () => {
  const scope = "[data-app='ghostwriter'] .bones-panel";
  const bad: readonly (readonly [string, string, string])[] = [
    ['a hex colour', `${scope} { background: #ff00aa; }`, 'hex colour'],
    ['a colour function', `${scope} { background: rgb(1 2 3); }`, 'colour function'],
    ['a colour name', `${scope} { color: hotpink-ish red; }`, 'colour name'],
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
  for (const [name, css, expected] of bad) {
    it(`flags ${name}`, () => {
      const hits = scanTheme(css);
      expect(hits.length, hits.join('; ')).toBeGreaterThan(0);
      expect(hits.join(' | ')).toContain(expected);
    });
  }

  it('allows the one override an App theme may make, and nothing else', () => {
    expect(scanTheme(`${scope} { --bones-accent-warm: var(--bones-accent); }`)).toEqual([]);
  });
});

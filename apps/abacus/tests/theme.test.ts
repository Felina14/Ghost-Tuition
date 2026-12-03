import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const raw = read('../theme.css');
const css = strip(raw);
const tokens = new Set([...strip(read('../../../skeleton/ui/tokens.css')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] as string));
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] as string).trim(), body: (m[2] as string).trim() }));
const declarations = rules.flatMap((r) => r.body.split(';').map((d) => d.trim()).filter((d) => d.length > 0).map((d) => ({ prop: d.slice(0, d.indexOf(':')).trim(), value: d.slice(d.indexOf(':') + 1).trim() })));

/** Common CSS colour names. A theme that names a colour instead of using a token breaks the shared look. */
const COLOUR_NAMES = /\b(?:red|green|blue|white|black|gr[ae]y|yellow|orange|purple|pink|brown|cyan|magenta|silver|gold|teal|navy|lime|maroon|olive|aqua|fuchsia|coral|salmon|violet|indigo|crimson|tomato|ivory|beige|khaki|orchid|plum|turquoise|lavender)\b/i;

describe('theme.css (Req 17.1, 17.2, 17.7)', () => {
  it('has rules and no at-rules, imports, fonts, images or animation', () => {
    expect(rules.length).toBeGreaterThan(0);
    expect(css).not.toContain('@');
    expect(css).not.toMatch(/url\s*\(/);
    expect(css).not.toMatch(/\b(?:animation|transition|transform)\b/);
  });

  it('uses no colour literal, colour function or colour name', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\s*\(/i);
    for (const d of declarations) expect(d.value, `${d.prop}: ${d.value}`).not.toMatch(COLOUR_NAMES);
  });

  it('takes every radius, font and shadow from a token, or leaves it alone', () => {
    const tokenOnly = /^(?:var\(--[\w-]+\)|0|none|inherit|initial)(?:\s+(?:var\(--[\w-]+\)|0))*$/;
    for (const d of declarations) {
      if (/(?:radius|font|shadow)/.test(d.prop)) expect(d.value, `${d.prop}: ${d.value}`).toMatch(tokenOnly);
    }
    expect(css).not.toMatch(/drop-shadow/);
  });

  it('reads only tokens that the Skeleton defines', () => {
    const used = [...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(0);
    for (const name of new Set(used)) expect(tokens.has(name), name).toBe(true);
  });

  it('defines no custom property except the three an app theme may override', () => {
    const allowed = new Set(['--bones-accent-warm', '--bones-decor-1', '--bones-decor-2']);
    for (const d of declarations) if (d.prop.startsWith('--')) expect(allowed.has(d.prop), d.prop).toBe(true);
  });

  it('applies only inside this App\'s stage', () => {
    for (const r of rules) for (const sel of r.selector.split(',')) expect(sel.trim().startsWith("[data-app='abacus']"), sel).toBe(true);
  });

  it('never removes a focus outline and never takes pointer events from content', () => {
    expect(css).not.toMatch(/outline\s*:\s*(?:none|0)\b/);
    for (const r of rules) if (/::(?:before|after)/.test(r.selector)) expect(r.body).toMatch(/pointer-events:\s*none/);
  });

  it('puts the decoration behind the content so it can cover nothing', () => {
    const deco = rules.find((r) => r.selector.includes('::before'));
    expect(deco?.body).toMatch(/z-index:\s*-1/);
    expect(rules.find((r) => r.selector.endsWith('.bones-panel'))?.body).toMatch(/isolation:\s*isolate/);
  });
});

describe('lesson.json header (Req 1.2, 17.5, 17.6)', () => {
  const has = existsSync(new URL('../lesson.json', import.meta.url));
  const manifest = (): { description: string; audience?: string; icon?: string; lessonNotes?: string[] } => JSON.parse(read('../lesson.json')) as { description: string; audience?: string; icon?: string; lessonNotes?: string[] };

  // lesson.json is written in task 11.1. Until then these checks are skipped visibly, and they run as soon as the file exists.
  it.skipIf(!has)('says it is a practice companion, not a replacement for a teacher', () => {
    // Once, as the first lesson note (first-run-fixes); the card shows that note, and the description does not repeat it.
    const d = (manifest().lessonNotes?.[0] ?? '').toLowerCase();
    expect(d).toContain('practice companion');
    expect(d).toMatch(/not a replacement for teachers/);
    expect(manifest().description.toLowerCase()).not.toContain('practice companion');
  });

  it.skipIf(!has)('has an audience of 1 to 80 characters', () => {
    const a = manifest().audience;
    expect(typeof a).toBe('string');
    expect(Array.from(a ?? '').length).toBeGreaterThanOrEqual(1);
    expect(Array.from(a ?? '').length).toBeLessThanOrEqual(80);
  });

  it.skipIf(!has)('uses the Skeleton beads icon and supplies no SVG, image or URL', () => {
    const m = manifest();
    expect(m.icon).toBe('counters');
    // The citation links in `sources` (abacus-solver Req 7.8) are references, not art: everything else must carry no SVG, image or address.
    const { sources, ...rest } = m as typeof m & { sources?: unknown };
    expect(JSON.stringify(rest)).not.toMatch(/<svg|https?:|\.(?:png|jpe?g|gif|svg|webp)\b/i);
    expect(JSON.stringify(sources ?? [])).not.toMatch(/<svg|\.(?:png|jpe?g|gif|svg|webp)\b/i);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const raw = readFileSync(new URL('./home.css', import.meta.url), 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every `@keyframes name { ... }` block, with the properties its frames set. */
function keyframes(): { name: string; props: Set<string> }[] {
  const out: { name: string; props: Set<string> }[] = [];
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}') depth -= 1;
      i += 1;
    }
    const body = css.slice(start, i - 1);
    const props = new Set<string>();
    for (const p of body.matchAll(/([a-z-]+)\s*:/g)) props.add(p[1] as string);
    out.push({ name: m[1] as string, props });
  }
  return out;
}

describe('home.css, scene part (P4, P7, P38)', () => {
  it('P4: has no literal colour', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(/);
    expect(css).not.toMatch(/:\s*(white|black|red|green|blue|gray|grey|orange|yellow|purple)\b/);
  });

  it('P4: the sky is a gradient from --bones-bg-2 (deep violet) to --bones-bg (near black), by token', () => {
    expect(css).toMatch(/\.bones-home-scene\s*\{[^}]*linear-gradient\(180deg,\s*var\(--bones-bg-2\),\s*var\(--bones-bg\)\)/);
  });

  it('P38: only transform and opacity are animated', () => {
    const frames = keyframes();
    expect(frames.length).toBeGreaterThanOrEqual(6);
    for (const k of frames) for (const p of k.props) expect(['transform', 'opacity'], `${k.name}: ${p}`).toContain(p);
    // The frames have no layout properties anywhere in the file's animations.
    expect(css).not.toMatch(/@keyframes[^{]*\{[^@]*\b(width|height|top|left|right|bottom|margin|padding)\s*:/);
  });

  it('every animation is under html[data-motion="on"] and inside the no-preference media query', () => {
    const noPref = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'), css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(noPref.length).toBeGreaterThan(100);
    // The reduce block is the one place outside it that names `animation`: it turns every loop off.
    const outside = css.replace(noPref, '').slice(0, css.indexOf('@media (prefers-reduced-motion: reduce)') - noPref.length);
    expect(outside).not.toMatch(/animation\s*:/);
    for (const m of noPref.matchAll(/([^{}]+)\{[^{}]*\banimation\s*:/g)) expect((m[1] as string).trim(), m[1]).toMatch(/^html\[data-motion='on'\]/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation:\s*none\s*!important/);
  });

  it('P7: loops of 3 s or more, except the window flicker, which is under 3 dips a second', () => {
    // Only declarations that repeat are loops. A trick, a ring, a fade or a puff plays once, on a click.
    const loops = [...css.matchAll(/animation:\s*([\w-]+)\s+([\d.]+)(ms|s)([^;]*);/g)].map((m) => ({ name: m[1] as string, ms: Number(m[2]) * (m[3] === 's' ? 1000 : 1), infinite: (m[4] as string).includes('infinite') }));
    const times = loops.filter((l) => l.infinite);
    expect(times.length).toBeGreaterThanOrEqual(6);
    for (const t of times) {
      if (t.name === 'bones-home-flicker') expect(1000 / t.ms).toBeLessThanOrEqual(3);
      else expect(t.ms, t.name).toBeGreaterThanOrEqual(3000);
    }
    // One bat and one shooting star per 20 s, the brief's "every 20 seconds or so".
    expect(times.find((t) => t.name === 'bones-home-bat')?.ms).toBe(20_000);
    expect(times.find((t) => t.name === 'bones-home-shoot')?.ms).toBe(20_000);
    // Every one-shot (a trick, the ring, the pop) lasts under 2.5 s, the length of a trick (Req 3.6).
    for (const l of loops.filter((x) => !x.infinite)) expect(l.ms, l.name).toBeLessThanOrEqual(2500);
  });

  it('glow blur is at most 12 px', () => {
    for (const m of css.matchAll(/drop-shadow\(\s*0\s+0\s+(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(12);
  });

  it('the scene never takes the pointer', () => {
    expect(css).toMatch(/\.bones-home-scene\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.bones-home-layer\s*\{[^}]*pointer-events:\s*none/);
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sceneSvg } from './scene';

describe('sceneSvg (P5)', () => {
  const svg = sceneSvg(document);

  it('is a decorative inline SVG', () => {
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.textContent).toBe('');
    expect(svg.querySelector('[tabindex]')).toBeNull();
  });

  it('has a moon, two hills, a crooked schoolhouse and two fog bands, and nothing else of note (screens-look Req 3.2)', () => {
    expect(svg.querySelectorAll('.bones-scene-moon')).toHaveLength(1);
    expect(svg.querySelectorAll('.bones-scene-hill')).toHaveLength(2);
    expect(svg.querySelectorAll('.bones-scene-fog')).toHaveLength(2);
    const school = svg.querySelector('.bones-scene-school') as SVGElement;
    expect(school).not.toBeNull();
    expect(school.getAttribute('transform')).toMatch(/rotate\(-?\d/); // crooked: it leans
    expect(svg.children).toHaveLength(6);
  });

  it('uses no literal colour in any fill, stroke or style', () => {
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(|\b(white|black|red|green|blue|gray|grey)\b/;
    for (const el of [svg, ...svg.querySelectorAll('*')]) {
      for (const name of ['fill', 'stroke', 'style']) {
        const v = el.getAttribute(name);
        if (v !== null) expect(v, `${el.getAttribute('class')} ${name}`).not.toMatch(literal);
      }
    }
    const filled = [...svg.querySelectorAll('*')].filter((e) => e.getAttribute('style')?.includes('fill'));
    expect(filled).toHaveLength(9); // the moon, two hills, two fog bands and the four parts of the schoolhouse
    for (const e of filled) expect(e.getAttribute('style')).toContain('var(--bones-');
  });
});

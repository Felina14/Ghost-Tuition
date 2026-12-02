// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sceneSvg, schoolhouseSvg } from './scene';

describe('sceneSvg (P5)', () => {
  const svg = sceneSvg(document);

  it('is a decorative inline SVG', () => {
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.textContent).toBe('');
    expect(svg.querySelector('[tabindex]')).toBeNull();
  });

  it('has a moon, two hills and two fog bands, and nothing else of note; the schoolhouse is its own picture (screens-look Req 3.2, fix A3)', () => {
    expect(svg.querySelectorAll('.bones-scene-moon')).toHaveLength(1);
    expect(svg.querySelectorAll('.bones-scene-hill')).toHaveLength(2);
    expect(svg.querySelectorAll('.bones-scene-fog')).toHaveLength(2);
    expect(svg.querySelector('.bones-scene-school')).toBeNull(); // the screen-filling scene crops its edges, so the school is placed by the layout
    expect(svg.children).toHaveLength(5);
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
    expect(filled).toHaveLength(5); // the moon, two hills and two fog bands
    for (const e of filled) expect(e.getAttribute('style')).toContain('var(--bones-');
  });
});

describe('schoolhouseSvg (screens-look fix A3)', () => {
  const svg = schoolhouseSvg(document);

  it('is a decorative inline SVG with no text and nothing focusable', () => {
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('class')).toBe('bones-scene-school');
    expect(svg.textContent).toBe('');
    expect(svg.querySelector('[tabindex]')).toBeNull();
  });

  it('is crooked: the house leans (a rotation and a skew), and it has a bell tower with a bell', () => {
    const house = svg.querySelector('g') as SVGGElement;
    expect(house.getAttribute('transform')).toMatch(/rotate\(-?[1-9]/);
    expect(house.getAttribute('transform')).toMatch(/skewX\(-?[1-9]/);
    expect(svg.querySelector('.bones-scene-bell')).not.toBeNull();
    expect(house.querySelectorAll('path, rect').length).toBeGreaterThanOrEqual(5); // wall, roof, tower, bell, window, door
  });

  it('uses tokens only, no literal colour', () => {
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(|\b(white|black|red|green|blue|gray|grey)\b/;
    const filled = [...svg.querySelectorAll('*')].filter((e) => e.getAttribute('style') !== null);
    expect(filled.length).toBeGreaterThanOrEqual(5);
    for (const e of filled) {
      expect(e.getAttribute('style')).not.toMatch(literal);
      expect(e.getAttribute('style')).toContain('var(--bones-');
    }
  });
});

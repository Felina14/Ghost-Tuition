// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { HOME_LAYER_COUNT, HOME_LAYER_DEPTHS } from '../constants';
import { SCENE_LAYER_NAMES, sceneLayers } from './sceneLayers';

/** The brief's five layers, far to near, written here and not read from the module. */
const BRIEF_LAYERS = ['stars', 'moon', 'far-hills', 'schoolhouse', 'near-ground'];
const LITERAL_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(|\b(white|black|red|green|blue|gray|grey|orange|yellow|purple)\b/;

describe('scene layers (P3, P4, P5, P6)', () => {
  const { root, layers } = sceneLayers(document);
  const all = [root, ...root.querySelectorAll('*')];

  it('P3: has exactly five layer groups in the brief order, one depth each', () => {
    expect(layers).toHaveLength(5);
    expect(HOME_LAYER_COUNT).toBe(5);
    expect(HOME_LAYER_DEPTHS).toHaveLength(layers.length);
    expect([...SCENE_LAYER_NAMES]).toEqual(BRIEF_LAYERS);
    expect([...root.children].map((c) => c.getAttribute('data-layer'))).toEqual(BRIEF_LAYERS);
    expect([...root.children]).toEqual(layers);
  });

  it('P4: at most 60 stars, each at opacity 0.5 or less, at most 6 fireflies, at most one bat', () => {
    const stars = [...root.querySelectorAll<SVGElement>('.bones-home-star')];
    expect(stars.length).toBeGreaterThan(20);
    expect(stars.length).toBeLessThanOrEqual(60);
    for (const s of stars) {
      const m = /opacity:\s*([\d.]+)/.exec(s.getAttribute('style') ?? '');
      expect(m, s.outerHTML).not.toBeNull();
      expect(Number(m?.[1])).toBeLessThanOrEqual(0.5);
    }
    expect(root.querySelectorAll('.bones-home-star--twinkle').length).toBeGreaterThan(0);
    expect(root.querySelectorAll('.bones-home-firefly').length).toBeGreaterThanOrEqual(1);
    expect(root.querySelectorAll('.bones-home-firefly').length).toBeLessThanOrEqual(6);
    expect(root.querySelectorAll('.bones-home-bat')).toHaveLength(1);
    expect(root.querySelectorAll('.bones-home-shooting')).toHaveLength(1);
  });

  it('P4: uses tokens only: no literal colour in any attribute, and every fill and stroke in a style is a var()', () => {
    for (const e of all) {
      for (const a of ['fill', 'stroke', 'style']) {
        const v = e.getAttribute(a);
        if (v !== null) expect(v, `${e.getAttribute('class')} ${a}`).not.toMatch(LITERAL_COLOUR);
      }
      const style = e.getAttribute('style') ?? '';
      for (const m of style.matchAll(/(?:^|;)\s*(?:fill|stroke):\s*([^;]+)/g)) {
        const value = (m[1] as string).trim();
        // A token, nothing, a mix of tokens, or the page's own fog gradient.
        expect(value === 'none' || value.startsWith('var(--bones-') || value.startsWith('color-mix(') || value.startsWith('url(#bones-home-'), `${e.getAttribute('class')}: ${value}`).toBe(true);
        if (value.startsWith('color-mix(')) expect(value).not.toMatch(LITERAL_COLOUR);
      }
    }
  });

  it('P5: has every named item: moon with craters and glow, bat, schoolhouse with bell tower, bell, four windows and a door ajar, tree, fence, pumpkins (3 or 4), exactly two gravestones', () => {
    const count = (sel: string): number => root.querySelectorAll(sel).length;
    expect(count('.bones-home-moon')).toBe(1);
    expect(count('.bones-home-moon-glow')).toBe(1);
    expect(count('.bones-home-crater')).toBeGreaterThanOrEqual(3);
    expect(count('.bones-home-bat')).toBe(1);
    expect(count('.bones-home-schoolhouse')).toBe(1);
    expect(count('.bones-home-tower')).toBe(1);
    expect(count('.bones-home-bell')).toBe(1);
    expect(count('.bones-home-window')).toBe(4);
    expect(count('.bones-home-doorway')).toBe(1);
    expect(count('.bones-home-doorleaf')).toBe(1);
    expect(count('.bones-home-doorlight')).toBe(1);
    expect(count('.bones-home-tree')).toBe(1);
    expect(count('.bones-home-branch')).toBeGreaterThanOrEqual(3);
    expect(count('.bones-home-fence')).toBe(1);
    expect(count('.bones-home-post')).toBeGreaterThanOrEqual(5);
    expect(count('.bones-home-pumpkin')).toBeGreaterThanOrEqual(3);
    expect(count('.bones-home-pumpkin')).toBeLessThanOrEqual(4);
    expect(count('.bones-home-gravestone')).toBe(2);
    expect(count('.bones-home-fog')).toBeGreaterThanOrEqual(1);
  });

  it('P5: the schoolhouse is crooked (a lean) and each layer is inline SVG with no image and no external reference', () => {
    expect(root.querySelector('.bones-home-schoolhouse')?.getAttribute('transform')).toMatch(/rotate\(-?[1-9]/);
    for (const l of layers) {
      expect(l.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(l.tagName.toLowerCase()).toBe('svg');
    }
    expect(root.querySelector('img, image, use, foreignObject, script')).toBeNull();
    for (const e of all) for (const a of ['href', 'xlink:href', 'src']) expect(e.getAttribute(a), a).toBeNull();
  });

  it('P6: every layer and the root are decorative: aria-hidden, no text, nothing focusable', () => {
    expect(root.getAttribute('aria-hidden')).toBe('true');
    for (const l of layers) expect(l.getAttribute('aria-hidden')).toBe('true');
    expect(root.textContent).toBe('');
    expect(root.querySelector('[tabindex], a, button, input')).toBeNull();
  });
});

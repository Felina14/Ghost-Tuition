// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bonesSvg } from './bones';
import { EXPRESSIONS, type Expression } from './expression';
import type { CharacterOptions } from './face';
import { GHOST_SCALLOPS, ghostSvg } from './ghost';

type Builder = (doc: Document, opts: CharacterOptions & { waving?: boolean }) => SVGSVGElement;
const builders: readonly [string, Builder][] = [
  ['bones', (d, o) => bonesSvg(d, o)],
  ['ghost', (d, o) => ghostSvg(d, o)],
];
const part = (svg: Element, name: string): Element => {
  const e = svg.querySelector(`[data-part="${name}"]`);
  if (!e) throw new Error(`no ${name}`);
  return e;
};
const ANIMATION_CLASSES = ['bones-bob', 'bones-blink', 'bones-wave'];
const classesOf = (svg: Element): string[] => [svg, ...svg.querySelectorAll('*')].flatMap((e) => (e.getAttribute('class') ?? '').split(/\s+/)).filter(Boolean);

describe.each(builders)('%s character', (_name, build) => {
  it('is an inline SVG that scales (view box, size) and needs no network (no image or href)', () => {
    const svg = build(document, { expression: 'happy', size: 96 });
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 120 120');
    expect(svg.getAttribute('width')).toBe('96');
    expect(svg.getAttribute('height')).toBe('96');
    expect(svg.querySelector('image, foreignObject, [href], [xlink\\:href]')).toBeNull();
  });

  it('draws each expression with a different eye shape, mouth shape and pose marker, and different shapes', () => {
    const made = EXPRESSIONS.map((expression) => build(document, { expression, size: 64 }));
    for (const part_ of ['eyes', 'mouth', 'arms'] as const) {
      const keys = made.map((svg) => {
        const p = part(svg, part_);
        return p.getAttribute('data-shape') ?? p.getAttribute('data-pose');
      });
      expect(new Set(keys).size, part_).toBe(EXPRESSIONS.length);
      expect(new Set(made.map((svg) => part(svg, part_).innerHTML)).size, `${part_} drawing`).toBe(EXPRESSIONS.length);
    }
    expect(made.map((s) => s.getAttribute('data-expression'))).toEqual([...EXPRESSIONS]);
  });

  it('has the eye, mouth and pose markers of the design table', () => {
    const shape = (e: Expression, p: string): string | null => part(build(document, { expression: e, size: 64 }), p).getAttribute('data-shape');
    expect([shape('happy', 'eyes'), shape('thinking', 'eyes'), shape('cheering', 'eyes')]).toEqual(['round', 'narrow', 'arc']);
    expect([shape('happy', 'mouth'), shape('thinking', 'mouth'), shape('cheering', 'mouth')]).toEqual(['smile', 'flat', 'open']);
    const pose = (e: Expression): string | null => part(build(document, { expression: e, size: 64 }), 'arms').getAttribute('data-pose');
    expect([pose('happy'), pose('thinking'), pose('cheering')]).toEqual(['wave', 'chin', 'both-up']);
  });

  it('has no hollow, angry, sad, cracked, bloody or frightening feature by name, class or attribute', () => {
    for (const expression of EXPRESSIONS) {
      const html = build(document, { expression, size: 64, label: 'Friendly face' }).outerHTML;
      expect(html).not.toMatch(/angry|sad|hollow|crack|blood|scary|fear|evil|dead|frown/i);
    }
  });

  it('every eye is a filled shape with a shine, or an upturned arc: never an empty socket', () => {
    for (const expression of EXPRESSIONS) {
      const eyes = part(build(document, { expression, size: 64 }), 'eyes');
      if (expression === 'cheering') expect(eyes.querySelectorAll('path.bones-char-line')).toHaveLength(2);
      else {
        expect(eyes.querySelectorAll('.bones-char-ink')).toHaveLength(2);
        expect(eyes.querySelectorAll('.bones-char-shine')).toHaveLength(2);
      }
    }
  });

  it('animates only when motion is allowed: animation classes are absent with reducedMotion', () => {
    for (const expression of EXPRESSIONS) {
      const still = classesOf(build(document, { expression, size: 64, reducedMotion: true, waving: true }));
      for (const c of ANIMATION_CLASSES) expect(still, c).not.toContain(c);
      const live = classesOf(build(document, { expression, size: 64, waving: true }));
      expect(live).toContain('bones-bob');
      expect(live).toContain('bones-blink');
    }
  });

  it('is aria-hidden unless it is given a label, and then it is an image with that name', () => {
    fc.assert(
      fc.property(fc.constantFrom(...EXPRESSIONS), fc.option(fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ''), { nil: undefined }), fc.integer({ min: 16, max: 400 }), fc.boolean(), (expression, label, size, reducedMotion) => {
        const svg = build(document, { expression, size, reducedMotion, ...(label !== undefined ? { label } : {}) });
        if (label === undefined) {
          expect(svg.getAttribute('aria-hidden')).toBe('true');
          expect(svg.hasAttribute('role')).toBe(false);
          expect(svg.hasAttribute('aria-label')).toBe(false);
        } else {
          expect(svg.hasAttribute('aria-hidden')).toBe(false);
          expect(svg.getAttribute('role')).toBe('img');
          expect(svg.getAttribute('aria-label')).toBe(label);
        }
        expect(svg.getAttribute('width')).toBe(String(size));
      }),
    );
  });

  it('a blank label does not make an unnamed image: it stays decorative', () => {
    const svg = build(document, { expression: 'happy', size: 64, label: '   ' });
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.hasAttribute('role')).toBe(false);
  });

  it('P5: has no hard-coded colour; every fill and stroke is none, currentColor or comes from a class', () => {
    for (const expression of EXPRESSIONS) {
      const svg = build(document, { expression, size: 64, waving: true });
      expect(svg.outerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
      for (const el of [svg, ...svg.querySelectorAll('*')]) {
        for (const attr of ['fill', 'stroke']) {
          const v = el.getAttribute(attr);
          if (v !== null) expect(['none', 'currentColor'], `${el.tagName} ${attr}`).toContain(v);
        }
        expect(el.hasAttribute('style')).toBe(false);
      }
    }
  });

  it('has a glow drawn as layered strokes, not a blur filter', () => {
    const svg = build(document, { expression: 'happy', size: 64 });
    expect(part(svg, 'glow').children.length).toBeGreaterThanOrEqual(2);
    expect(svg.querySelector('filter, feGaussianBlur')).toBeNull();
    expect(svg.outerHTML).not.toMatch(/filter=/);
  });

  it('has a soft glow wrapper behind the body: the glow comes first in paint order', () => {
    const svg = build(document, { expression: 'happy', size: 64 });
    expect(svg.firstElementChild?.getAttribute('data-part')).toBe('glow');
  });
});

describe('bones wave', () => {
  it('the hand waves only for the happy pose when asked to', () => {
    expect(classesOf(bonesSvg(document, { expression: 'happy', size: 64, waving: true }))).toContain('bones-wave');
    expect(classesOf(bonesSvg(document, { expression: 'happy', size: 64 }))).not.toContain('bones-wave');
    expect(classesOf(bonesSvg(document, { expression: 'thinking', size: 64, waving: true }))).not.toContain('bones-wave');
    expect(classesOf(bonesSvg(document, { expression: 'cheering', size: 64, waving: true }))).not.toContain('bones-wave');
  });
});

describe('ghost wave', () => {
  it('the raised hand of the happy pose waves when motion is allowed, and no other pose waves', () => {
    expect(classesOf(ghostSvg(document, { expression: 'happy', size: 64 }))).toContain('bones-wave');
    expect(classesOf(ghostSvg(document, { expression: 'happy', size: 64, reducedMotion: true }))).not.toContain('bones-wave');
    expect(classesOf(ghostSvg(document, { expression: 'thinking', size: 64 }))).not.toContain('bones-wave');
    expect(classesOf(ghostSvg(document, { expression: 'cheering', size: 64 }))).not.toContain('bones-wave');
  });
});

describe('ghost hem', () => {
  it('the sheet has the scalloped hem: one arc per scallop along the bottom', () => {
    const sheet = part(ghostSvg(document, { expression: 'happy', size: 64 }), 'body');
    expect(sheet.getAttribute('data-scallops')).toBe(String(GHOST_SCALLOPS));
    expect(GHOST_SCALLOPS).toBeGreaterThanOrEqual(3);
    const hem = (sheet.getAttribute('d') ?? '').match(/a9\.5 9\.5 0 0 1 -19 0/g) ?? [];
    expect(hem).toHaveLength(GHOST_SCALLOPS);
  });

  it('the hem closes the body width exactly: scallop widths add up to the 76 unit sheet', () => {
    expect(GHOST_SCALLOPS * 19).toBe(76);
  });

  it('the sheet is translucent at the ghost fill alpha shared with the canvas skin', () => {
    const sheet = part(ghostSvg(document, { expression: 'happy', size: 64 }), 'body');
    expect(Number(sheet.getAttribute('fill-opacity'))).toBeGreaterThanOrEqual(0.8);
    expect(Number(sheet.getAttribute('fill-opacity'))).toBeLessThan(1);
  });

  it('has no legs: only the sheet, arms and face', () => {
    const parts = [...ghostSvg(document, { expression: 'happy', size: 64 }).querySelectorAll(':scope > [data-part]')].map((e) => e.getAttribute('data-part'));
    expect(parts).toEqual(['glow', 'body', 'arms', 'face']);
  });
});

describe('bones body', () => {
  it('is a head, a ribcage and arms, with a glow behind', () => {
    const parts = [...bonesSvg(document, { expression: 'happy', size: 64 }).querySelectorAll(':scope > [data-part]')].map((e) => e.getAttribute('data-part'));
    expect(parts).toEqual(['glow', 'body', 'arms', 'head']);
  });

  it('cheering raises two hands, happy and thinking one', () => {
    const hands = (e: Expression): number => bonesSvg(document, { expression: e, size: 64 }).querySelectorAll('[data-part="hand"]').length;
    expect([hands('happy'), hands('thinking'), hands('cheering')]).toEqual([1, 1, 2]);
  });
});

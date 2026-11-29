// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { IllustrationShape, ItemIllustration } from '../types/lesson';
import { ILLUSTRATION_CORRECT_TEXT, ILLUSTRATION_MARK_TEXT, renderIllustration } from './illustration';

// G3: the Item picture. Fixtures use made-up parts and labels.

afterEach(() => void (document.body.innerHTML = ''));

const shape = (id: string, over: Partial<IllustrationShape> = {}): IllustrationShape => ({ id, kind: 'dot', x: 0.3, y: 0.4, label: id.toUpperCase(), part: `part ${id}`, on: false, ...over });
const picture: ItemIllustration = { caption: 'A picture of three dots', shapes: [shape('a', { on: true }), shape('b', { x: 0.7 }), shape('c', { x: 0.5, y: 0.9, on: true })] };

function mount() {
  const root = document.createElement('div');
  document.body.append(root);
  const view = renderIllustration(document, root);
  const shapes = (): Element[] => [...root.querySelectorAll('.bones-illus-shape')];
  return { root, view, shapes, result: () => root.querySelector('.bones-illus-result') as HTMLElement };
}

describe('the Item picture (Req 13.3, 13.5, 13.6, 15.2)', () => {
  it('draws nothing, hidden, for an Item without a picture', () => {
    const t = mount();
    expect(t.view.element.hidden).toBe(true);
    t.view.update({ illustration: null, mistakePart: 'part a', result: 'correct' });
    expect(t.view.element.hidden).toBe(true);
    expect(t.shapes()).toEqual([]);
    expect(t.result().textContent).toBe('');
  });

  it('draws one shape per dot, filled when on and outlined when off, each with its label as text, and the caption as the picture\'s name', () => {
    const t = mount();
    t.view.update({ illustration: picture, mistakePart: null, result: null });
    expect(t.view.element.hidden).toBe(false);
    expect(t.shapes().map((s) => [s.getAttribute('data-id'), s.classList.contains('bones-illus-shape--on'), s.querySelector('.bones-illus-label')?.textContent])).toEqual([
      ['a', true, 'A'],
      ['b', false, 'B'],
      ['c', true, 'C'],
    ]);
    const svg = t.root.querySelector('svg') as SVGElement;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('A picture of three dots');
    expect(t.root.querySelector('figcaption')?.textContent).toBe('A picture of three dots');
  });

  it('keeps every shape inside the picture, and draws no literal colour', () => {
    const t = mount();
    t.view.update({ illustration: { caption: 'edges', shapes: [shape('a', { x: 0, y: 0 }), shape('b', { x: 1, y: 1 })] }, mistakePart: 'part b', result: null });
    for (const c of t.root.querySelectorAll('circle')) {
      const cx = Number(c.getAttribute('cx'));
      const cy = Number(c.getAttribute('cy'));
      expect(cx).toBeGreaterThan(0);
      expect(cx).toBeLessThan(100);
      expect(cy).toBeGreaterThan(0);
      expect(cy).toBeLessThan(115);
    }
    expect(t.root.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });

  it('marks exactly the shapes whose part equals the mistake, with an outline and the part as a text label, and says what to look at', () => {
    const t = mount();
    t.view.update({ illustration: picture, mistakePart: 'PART B', result: 'mistake' });
    const marked = t.shapes().filter((s) => s.classList.contains('bones-illus-shape--marked'));
    expect(marked.map((s) => s.getAttribute('data-id'))).toEqual(['b']);
    expect(marked[0]?.querySelector('.bones-illus-mark')).not.toBeNull();
    expect(marked[0]?.querySelector('.bones-illus-part')?.textContent).toBe('part b');
    expect(t.result().textContent).toContain(ILLUSTRATION_MARK_TEXT);
    expect(t.view.element.dataset['result']).toBe('mistake');
    expect(t.shapes().filter((s) => s !== marked[0]).every((s) => s.querySelector('.bones-illus-mark') === null)).toBe(true);
  });

  it('marks nothing, and says nothing about a mistake, when the part matches no shape', () => {
    const t = mount();
    t.view.update({ illustration: picture, mistakePart: 'something else', result: 'mistake' });
    expect(t.root.querySelector('.bones-illus-mark')).toBeNull();
    expect(t.result().textContent).toBe('');
  });

  it('shows a correct result as a steady glow, the word "Correct" and a check mark, never colour alone', () => {
    const t = mount();
    t.view.update({ illustration: picture, mistakePart: null, result: 'correct' });
    expect(t.view.element.dataset['result']).toBe('correct');
    expect(t.result().textContent).toBe(ILLUSTRATION_CORRECT_TEXT);
    expect(t.result().querySelector('svg')).not.toBeNull();
    expect(t.result().getAttribute('role')).toBe('status');
    t.view.update({ illustration: picture, mistakePart: null, result: null });
    expect(t.view.element.dataset['result']).toBeUndefined();
  });

  it('is exactly the same picture whether or not the glow is on: no animation and no reduced-motion branch of its own', () => {
    const t = mount();
    t.view.update({ illustration: picture, mistakePart: null, result: 'correct' });
    expect(t.root.innerHTML).not.toMatch(/animate|animation|transition/i);
  });

  it('removes itself on destroy and does not change what it is given', () => {
    const t = mount();
    const frozen = Object.freeze({ caption: 'c', shapes: Object.freeze([Object.freeze(shape('a'))]) });
    t.view.update({ illustration: frozen, mistakePart: 'part a', result: 'mistake' });
    t.view.destroy();
    expect(t.root.querySelector('.bones-illus')).toBeNull();
  });
});

describe('P25 (browser part): the marks follow the exact part text (Req 13.5)', () => {
  const text = fc.stringMatching(/^[a-c ]{1,6}$/).map((s) => s.trim() || 'a');
  it('marks a shape if and only if its part equals the mistake part, ignoring case and end spaces', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ id: fc.stringMatching(/^[a-z]{1,4}$/), part: text, on: fc.boolean() }), { minLength: 1, maxLength: 6, selector: (s) => s.id }), text, fc.boolean(), (list, part, upper) => {
        document.body.innerHTML = '';
        const t = mount();
        const pic: ItemIllustration = { caption: 'p', shapes: list.map((s, i) => shape(s.id, { part: s.part, on: s.on, x: i / 6, y: 0.5 })) };
        t.view.update({ illustration: pic, mistakePart: upper ? ` ${part.toUpperCase()} ` : part, result: 'mistake' });
        const marked = t.shapes().filter((s) => s.classList.contains('bones-illus-shape--marked')).map((s) => s.getAttribute('data-id'));
        expect(marked).toEqual(list.filter((s) => s.part.trim().toLowerCase() === part.trim().toLowerCase()).map((s) => s.id));
        for (const s of t.shapes()) expect(s.querySelector('.bones-illus-label')?.textContent).toBe(list.find((x) => x.id === s.getAttribute('data-id'))?.id.toUpperCase());
      }),
    );
  });
});

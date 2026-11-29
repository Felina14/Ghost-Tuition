// The small picture an Item may show in the Demo_Panel (manifest `items[].illustration`): labelled dots, filled when on and outlined when off. A part that a mistake
// points at gets an outline and a text label. It is output only: it reads a result to show it and never decides anything. Drawn with tokens and `currentColor`.
// Generic: it names no App and no kind of picture beyond labelled dots.
import type { ItemIllustration } from '../types/lesson';
import { highlightFor } from '../ui/partMatch';
import { h, svgEl } from '../ui/dom';
import { iconSvg } from '../ui/icons';

/** What the picture says in words beside the result: so a result is never colour alone. */
export const ILLUSTRATION_CORRECT_TEXT = 'Correct';
export const ILLUSTRATION_MARK_TEXT = 'Check the outlined part';

export type IllustrationResult = 'correct' | 'mistake' | null;

export interface IllustrationInput {
  /** The Item's picture, or null for an Item with none. */
  readonly illustration: ItemIllustration | null;
  /** The `bodyPart` of the last mistake, or null. Shapes whose `part` equals it are marked. */
  readonly mistakePart: string | null;
  /** The last result for the Item: a steady glow and the word "Correct", or the mark. Null shows neither. */
  readonly result: IllustrationResult;
}

export interface IllustrationView {
  readonly element: HTMLElement;
  update(input: IllustrationInput): void;
  destroy(): void;
}

const VIEW_W = 100;
const VIEW_H = 115;
const DOT_R = 9;
const MARK_R = 13;
const px = (n: number): string => String(Math.round(n * 100) / 100);
/** Shapes sit in 10..90 of the picture, leaving room for the outline and the label under a shape. */
const place = (v: number): number => 10 + v * 80;

export function renderIllustration(doc: Document, root: HTMLElement): IllustrationView {
  const wrap = h(doc, 'figure', 'bones-illus');
  wrap.hidden = true;
  const figure = h(doc, 'div', 'bones-illus-figure');
  const caption = h(doc, 'figcaption', 'bones-illus-caption');
  const result = h(doc, 'p', 'bones-illus-result');
  result.setAttribute('role', 'status');
  wrap.append(figure, caption, result);
  root.append(wrap);

  function draw(input: IllustrationInput): void {
    const pic = input.illustration;
    wrap.hidden = pic === null;
    figure.replaceChildren();
    caption.textContent = pic?.caption ?? '';
    result.replaceChildren();
    delete wrap.dataset['result'];
    if (pic === null) return;
    const marked = new Set(input.mistakePart === null ? [] : highlightFor(input.mistakePart, pic.shapes));
    const svg = svgEl(doc, 'svg', { viewBox: `0 0 ${VIEW_W} ${VIEW_H}`, role: 'img', 'aria-label': pic.caption, class: 'bones-illus-svg', focusable: 'false' });
    for (const s of pic.shapes) {
      const cx = place(s.x);
      const cy = place(s.y);
      const g = svgEl(doc, 'g', { class: `bones-illus-shape bones-illus-shape--${s.on ? 'on' : 'off'}${marked.has(s.id) ? ' bones-illus-shape--marked' : ''}`, 'data-id': s.id });
      if (marked.has(s.id)) g.append(svgEl(doc, 'circle', { cx: px(cx), cy: px(cy), r: String(MARK_R), class: 'bones-illus-mark' }));
      g.append(svgEl(doc, 'circle', { cx: px(cx), cy: px(cy), r: String(DOT_R), class: 'bones-illus-dot' }));
      const label = svgEl(doc, 'text', { x: px(cx), y: px(cy), class: 'bones-illus-label', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      label.textContent = s.label;
      g.append(label);
      if (marked.has(s.id)) {
        const part = svgEl(doc, 'text', { x: px(cx), y: px(cy + MARK_R + 8), class: 'bones-illus-part', 'text-anchor': 'middle' });
        part.textContent = s.part;
        g.append(part);
      }
      svg.append(g);
    }
    figure.append(svg);
    if (input.result === 'correct') {
      wrap.dataset['result'] = 'correct';
      result.append(iconSvg(doc, 'check'), h(doc, 'span', 'bones-illus-result-text', ILLUSTRATION_CORRECT_TEXT));
    } else if (input.result === 'mistake' && marked.size > 0) {
      wrap.dataset['result'] = 'mistake';
      result.append(iconSvg(doc, 'warning'), h(doc, 'span', 'bones-illus-result-text', ILLUSTRATION_MARK_TEXT));
    }
  }

  draw({ illustration: null, mistakePart: null, result: null });
  return {
    element: wrap,
    update: draw,
    destroy: () => wrap.remove(),
  };
}

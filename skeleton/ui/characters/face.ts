import { svgEl } from '../dom';
import { ANIM_ATTR } from '../motion';
import type { Expression } from './expression';

export interface FaceSpec {
  readonly expression: Expression;
  /** Centre of the face, in the character's 120 x 120 view box. */
  readonly cx: number;
  readonly eyeY: number;
  readonly eyeDx: number;
  readonly mouthY: number;
  /** Add the `bones-blink` class to the eyes (only when motion is allowed). */
  readonly blink: boolean;
}

/**
 * Eyes and mouth shared by Bones and the Ghost. Each expression has its own eye shape, mouth shape and a data
 * marker for each, so the difference is in the shapes and tests can see it (Req 7.2, 8.2):
 *  happy: round eyes with a shine, a wide smile. thinking: one eye narrowed and looking up, a small flat curve.
 *  cheering: upturned arcs for eyes, an open smile. No shape is hollow, angry or sad (Req 7.3).
 */
export function faceGroup(doc: Document, spec: FaceSpec): SVGGElement {
  const { cx, eyeY, eyeDx, mouthY, expression } = spec;
  const g = svgEl(doc, 'g', { 'data-part': 'face' });

  const eyes = svgEl(doc, 'g', { 'data-part': 'eyes', 'data-shape': expression === 'cheering' ? 'arc' : expression === 'thinking' ? 'narrow' : 'round', class: spec.blink ? 'bones-eyes bones-blink' : 'bones-eyes', [ANIM_ATTR]: 'bones-blink' });
  for (const side of [-1, 1] as const) {
    const x = cx + side * eyeDx;
    if (expression === 'cheering') {
      eyes.append(svgEl(doc, 'path', { d: `M${x - 7} ${eyeY + 3} Q${x} ${eyeY - 9} ${x + 7} ${eyeY + 3}`, class: 'bones-char-line bones-char-line--thick' }));
    } else if (expression === 'thinking' && side === -1) {
      eyes.append(svgEl(doc, 'ellipse', { cx: String(x), cy: String(eyeY), rx: '8', ry: '5.5', class: 'bones-char-ink' }), svgEl(doc, 'circle', { cx: String(x + 3), cy: String(eyeY - 2), r: '2.2', class: 'bones-char-shine' }));
    } else {
      eyes.append(svgEl(doc, 'circle', { cx: String(x), cy: String(eyeY), r: '8', class: 'bones-char-ink' }), svgEl(doc, 'circle', { cx: String(x + (expression === 'thinking' ? 3 : 2.5)), cy: String(eyeY - (expression === 'thinking' ? 3.5 : 3)), r: '2.6', class: 'bones-char-shine' }));
    }
  }

  const mouth = svgEl(doc, 'g', { 'data-part': 'mouth', 'data-shape': expression === 'cheering' ? 'open' : expression === 'thinking' ? 'flat' : 'smile' });
  if (expression === 'cheering') {
    mouth.append(svgEl(doc, 'path', { d: `M${cx - 11} ${mouthY - 1} Q${cx} ${mouthY + 16} ${cx + 11} ${mouthY - 1} Z`, class: 'bones-char-ink' }));
  } else if (expression === 'thinking') {
    mouth.append(svgEl(doc, 'path', { d: `M${cx - 6} ${mouthY + 2} Q${cx} ${mouthY + 4} ${cx + 6} ${mouthY + 2}`, class: 'bones-char-line' }));
  } else {
    mouth.append(svgEl(doc, 'path', { d: `M${cx - 12} ${mouthY} Q${cx} ${mouthY + 12} ${cx + 12} ${mouthY}`, class: 'bones-char-line' }));
  }
  g.append(eyes, mouth);
  return g;
}

/** What every character builder takes. */
export interface CharacterOptions {
  readonly expression: Expression;
  /** Width and height in CSS pixels. */
  readonly size: number;
  /** Gives the SVG `role="img"` and this name. Without it the SVG is decorative (`aria-hidden`), Req 7.6. */
  readonly label?: string;
  /** Prefers a still pose: no animation classes at all (Req 7.5). The stylesheet also stops them under Reduced_Motion. */
  readonly reducedMotion?: boolean;
}

/**
 * Whether a character is drawn still. The caller's `reducedMotion` wins; without one, the page-wide setting that
 * `watchMotion` writes on `<html data-reduced-motion>` decides, so a character built after the setting changed matches it.
 */
export function drawsStill(doc: Document, opts: Pick<CharacterOptions, 'reducedMotion'>): boolean {
  return opts.reducedMotion ?? doc.documentElement?.dataset['reducedMotion'] === 'true';
}

/** The SVG shell: size, view box, accessibility and the bob class. */
export function characterRoot(doc: Document, kind: 'bones' | 'ghost', opts: CharacterOptions): SVGSVGElement {
  const classes = ['bones-char', `bones-char--${kind}`];
  if (!drawsStill(doc, opts)) classes.push('bones-bob');
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 120 120', width: String(opts.size), height: String(opts.size), class: classes.join(' '), focusable: 'false', 'data-character': kind, 'data-expression': opts.expression, [ANIM_ATTR]: 'bones-bob' });
  if (opts.label !== undefined && opts.label.trim() !== '') {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opts.label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  return svg;
}

/** A small bony or mitt hand at (x, y). The inner group is the part that waves, so the CSS transform never replaces the position. */
export function handGroup(doc: Document, x: number, y: number, opts: { readonly wave: boolean; readonly motion: boolean; readonly flip?: boolean }): SVGGElement {
  const outer = svgEl(doc, 'g', { transform: `translate(${x} ${y})${opts.flip ? ' scale(-1 1)' : ''}`, 'data-part': 'hand' });
  const inner = svgEl(doc, 'g', { class: opts.wave && opts.motion ? 'bones-hand bones-wave' : 'bones-hand', ...(opts.wave ? { [ANIM_ATTR]: 'bones-wave' } : {}) });
  inner.append(
    svgEl(doc, 'rect', { x: '-5.5', y: '-5', width: '11', height: '10', rx: '4.5', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'rect', { x: '-5.5', y: '-12', width: '3.4', height: '8', rx: '1.7', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'rect', { x: '-1.7', y: '-13.5', width: '3.4', height: '9', rx: '1.7', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'rect', { x: '2.1', y: '-12', width: '3.4', height: '8', rx: '1.7', class: 'bones-char-skin bones-char-edge' }),
  );
  outer.append(inner);
  return outer;
}

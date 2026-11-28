import { svgEl } from '../dom';
import { characterRoot, drawsStill, faceGroup, handGroup, type CharacterOptions } from './face';

export interface BonesOptions extends CharacterOptions {
  /** Adds the small wave to the raised hand of the `happy` pose. Ignored by the other poses. */
  readonly waving?: boolean;
}

/** Arm end points (shoulder to hand) for each pose. */
const POSES = {
  happy: { pose: 'wave', left: [40, 98, 28, 112], right: [80, 98, 98, 74], hands: [[98, 66]] },
  thinking: { pose: 'chin', left: [40, 98, 28, 112], right: [80, 98, 70, 86], hands: [[66, 80]] },
  cheering: { pose: 'both-up', left: [40, 98, 24, 70], right: [80, 98, 96, 70], hands: [[22, 62], [98, 62]] },
} as const;

/**
 * Bones: a rounded bone-white skeleton with a soft layered-stroke glow, big friendly eyes, a mouth and a bony hand
 * (design.md, "Characters"). Fills and strokes come from CSS classes that read Tokens, so this file has no colour.
 * The three expressions differ in eye shape, mouth shape and pose (hand up, hand at the chin, both hands up).
 */
export function bonesSvg(doc: Document, opts: BonesOptions): SVGSVGElement {
  const svg = characterRoot(doc, 'bones', opts);
  const motion = !drawsStill(doc, opts);
  const p = POSES[opts.expression];

  // Glow first, behind everything: two wide translucent strokes around the skull (cheap, no blur filter).
  const glow = svgEl(doc, 'g', { 'data-part': 'glow', class: 'bones-char-glow' });
  glow.append(svgEl(doc, 'ellipse', { cx: '60', cy: '44', rx: '32', ry: '28', 'stroke-width': '12', 'stroke-opacity': '0.16' }), svgEl(doc, 'ellipse', { cx: '60', cy: '44', rx: '32', ry: '28', 'stroke-width': '6', 'stroke-opacity': '0.3' }));

  const body = svgEl(doc, 'g', { 'data-part': 'body' });
  body.append(
    svgEl(doc, 'rect', { x: '55', y: '80', width: '10', height: '12', rx: '3', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'rect', { x: '38', y: '90', width: '44', height: '26', rx: '12', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'path', { d: 'M46 99h28M48 106h24', class: 'bones-char-line bones-char-line--thin' }),
  );

  const arms = svgEl(doc, 'g', { 'data-part': 'arms', 'data-pose': p.pose });
  for (const [x1, y1, x2, y2] of [p.left, p.right]) arms.append(svgEl(doc, 'line', { x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2), class: 'bones-char-arm' }));
  p.hands.forEach(([x, y], i) => arms.append(handGroup(doc, x as number, y as number, { wave: opts.waving === true && opts.expression === 'happy' && i === 0, motion })));

  const head = svgEl(doc, 'g', { 'data-part': 'head' });
  head.append(
    svgEl(doc, 'rect', { x: '44', y: '64', width: '32', height: '18', rx: '8', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'ellipse', { cx: '60', cy: '44', rx: '32', ry: '28', class: 'bones-char-skin bones-char-edge' }),
    svgEl(doc, 'path', { d: 'M52 73v6M60 73v6M68 73v6', class: 'bones-char-line bones-char-line--thin' }),
    faceGroup(doc, { expression: opts.expression, cx: 60, eyeY: 44, eyeDx: 13, mouthY: 59, blink: motion }),
  );

  svg.append(glow, body, arms, head);
  return svg;
}

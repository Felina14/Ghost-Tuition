import { GHOST_FILL_ALPHA } from '../../constants';
import { svgEl } from '../dom';
import { ANIM_ATTR } from '../motion';
import { characterRoot, drawsStill, faceGroup, type CharacterOptions } from './face';

/** The hem has this many scallops, each 19 wide across the 76 wide body. */
export const GHOST_SCALLOPS = 4;

/** Nub arms for each pose: [x, y, tilt in degrees]. */
const POSES = {
  happy: { pose: 'wave', nubs: [[19, 78, 10], [102, 58, -35]] },
  thinking: { pose: 'chin', nubs: [[19, 78, 10], [66, 76, 0]] },
  cheering: { pose: 'both-up', nubs: [[16, 56, 30], [104, 56, -30]] },
} as const;

/**
 * The Ghost: a soft translucent sheet with round shining eyes, a scalloped hem and small nub arms (design.md,
 * "Characters"). The sheet's fill uses GHOST_FILL_ALPHA like the canvas ghost skin. No Token colours here: classes
 * in components.css carry them.
 */
export function ghostSvg(doc: Document, opts: CharacterOptions): SVGSVGElement {
  const svg = characterRoot(doc, 'ghost', opts);
  const motion = !drawsStill(doc, opts);
  const p = POSES[opts.expression];

  const scallops = Array.from({ length: GHOST_SCALLOPS }, () => 'a9.5 9.5 0 0 1 -19 0').join(' ');
  const outline = `M22 98V52a38 38 0 0 1 76 0V98 ${scallops}Z`;

  const glow = svgEl(doc, 'g', { 'data-part': 'glow', class: 'bones-char-glow' });
  glow.append(svgEl(doc, 'path', { d: outline, 'stroke-width': '12', 'stroke-opacity': '0.16' }), svgEl(doc, 'path', { d: outline, 'stroke-width': '6', 'stroke-opacity': '0.3' }));

  const sheet = svgEl(doc, 'path', { d: outline, 'data-part': 'body', 'data-scallops': String(GHOST_SCALLOPS), 'fill-opacity': String(GHOST_FILL_ALPHA), class: 'bones-char-skin bones-char-edge' });

  const arms = svgEl(doc, 'g', { 'data-part': 'arms', 'data-pose': p.pose });
  p.nubs.forEach(([x, y, tilt], i) => {
    const nub = svgEl(doc, 'ellipse', { cx: '0', cy: '0', rx: '5.5', ry: '9', class: 'bones-char-skin bones-char-edge' });
    const outer = svgEl(doc, 'g', { transform: `translate(${x} ${y}) rotate(${tilt})`, 'data-part': 'hand' });
    const waves = opts.expression === 'happy' && i === 1;
    const inner = svgEl(doc, 'g', { class: motion && waves ? 'bones-hand bones-wave' : 'bones-hand', ...(waves ? { [ANIM_ATTR]: 'bones-wave' } : {}) });
    inner.append(nub);
    outer.append(inner);
    arms.append(outer);
  });

  svg.append(glow, sheet, arms, faceGroup(doc, { expression: opts.expression, cx: 60, eyeY: 52, eyeDx: 14, mouthY: 68, blink: motion }));
  return svg;
}

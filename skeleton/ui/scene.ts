import { svgEl } from './dom';

/**
 * The haunted night scene behind the Hub (lean-ui Req 1.7): a moon, two hill silhouettes and two bands of fog, in one
 * inline SVG. Colours come from tokens only (the `style` attribute reads `var(--bones-...)`), so a theme change needs no
 * edit here. It is decorative: `aria-hidden`, no text, no bat, no graveyard and no stars layer. Fog drifts only under
 * `html[data-motion="on"]` (lean.css); otherwise it is still.
 */
export function sceneSvg(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 1600 900', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false', class: 'bones-scene' });
  const moon = svgEl(doc, 'circle', { cx: '1240', cy: '190', r: '90', class: 'bones-scene-moon' });
  moon.setAttribute('style', 'fill: var(--bones-moon); filter: drop-shadow(var(--bones-glow-bone))');
  const farHill = svgEl(doc, 'path', { d: 'M0 640 C 220 560 420 560 640 620 C 860 680 1060 560 1280 590 C 1420 610 1520 640 1600 620 L1600 900 L0 900 Z', class: 'bones-scene-hill bones-scene-hill--far' });
  farHill.setAttribute('style', 'fill: var(--bones-hill-1)');
  const fogA = svgEl(doc, 'ellipse', { cx: '420', cy: '700', rx: '520', ry: '60', class: 'bones-scene-fog bones-scene-fog--a' });
  const fogB = svgEl(doc, 'ellipse', { cx: '1180', cy: '760', rx: '480', ry: '50', class: 'bones-scene-fog bones-scene-fog--b' });
  for (const f of [fogA, fogB]) f.setAttribute('style', 'fill: var(--bones-bone); fill-opacity: 0.08');
  const nearHill = svgEl(doc, 'path', { d: 'M0 760 C 260 700 520 720 760 770 C 1000 820 1240 720 1600 760 L1600 900 L0 900 Z', class: 'bones-scene-hill bones-scene-hill--near' });
  nearHill.setAttribute('style', 'fill: var(--bones-hill-2)');
  svg.append(moon, farHill, fogA, fogB, nearHill);
  return svg;
}

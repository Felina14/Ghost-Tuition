import { svgEl } from './dom';

/**
 * The haunted night scene behind the Hub (lean-ui Req 1.7): a moon, two hill silhouettes, a crooked schoolhouse and two bands of fog, in one
 * inline SVG. Colours come from tokens only (the `style` attribute reads `var(--bones-...)`), so a theme change needs no
 * edit here. It is decorative: `aria-hidden`, no text, no bat and no stars layer. Fog drifts only under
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
  // A crooked little schoolhouse on the far hill (screens-look Req 3.2): a leaning wall, a tilted roof, a bell tower and one lit window. Silhouette only.
  // At the far left of the hill, where the Hub keeps no title, Bones or door, so it stays in sight.
  const school = svgEl(doc, 'g', { class: 'bones-scene-school', transform: 'translate(-230 40) rotate(-4 330 560)' });
  const wall = svgEl(doc, 'path', { d: 'M250 600 L250 520 L410 512 L414 600 Z' });
  const roof = svgEl(doc, 'path', { d: 'M236 524 L330 456 L428 516 Z' });
  const tower = svgEl(doc, 'path', { d: 'M312 470 L312 430 L344 426 L346 466 Z M306 432 L328 404 L352 428 Z' });
  for (const part of [wall, roof, tower]) part.setAttribute('style', 'fill: var(--bones-border)'); // a little lighter than the hills, so the shape reads against the sky
  const window = svgEl(doc, 'rect', { x: '300', y: '540', width: '22', height: '22', rx: '3' });
  window.setAttribute('style', 'fill: var(--bones-flame); fill-opacity: 0.6');
  school.append(wall, roof, tower, window);
  svg.append(moon, farHill, school, fogA, fogB, nearHill);
  return svg;
}

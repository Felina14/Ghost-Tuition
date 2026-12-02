import { svgEl } from './dom';

/**
 * The haunted night scene behind the Hub (lean-ui Req 1.7): a moon, two hill silhouettes and two bands of fog, in one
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
  svg.append(moon, farHill, fogA, fogB, nearHill);
  return svg;
}

/**
 * A crooked little schoolhouse silhouette (screens-look Req 3.2): a leaning wall, a tilted roof, a small bell tower with its bell, and one lit window.
 * Its own small SVG, so a screen can place it where nothing else is (the Hub puts it at the `school` rectangle of its layout). Decorative, tokens only.
 */
export function schoolhouseSvg(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 120 130', 'aria-hidden': 'true', focusable: 'false', class: 'bones-scene-school' });
  const house = svgEl(doc, 'g', { transform: 'rotate(-7 60 128) skewX(-4)' });
  const wall = svgEl(doc, 'path', { d: 'M18 128 L20 70 L100 64 L104 128 Z' });
  const roof = svgEl(doc, 'path', { d: 'M8 74 L58 30 L112 68 Z' });
  const tower = svgEl(doc, 'path', { d: 'M48 40 L48 18 L68 16 L70 38 Z M44 19 L57 2 L72 17 Z' });
  for (const part of [wall, roof, tower]) part.setAttribute('style', 'fill: var(--bones-border)'); // a little lighter than the hills, so the shape reads against the sky
  const bell = svgEl(doc, 'path', { d: 'M54 34 Q58 22 63 33 Z', class: 'bones-scene-bell' });
  bell.setAttribute('style', 'fill: var(--bones-brass)');
  const window = svgEl(doc, 'rect', { x: '34', y: '86', width: '18', height: '18', rx: '3' });
  window.setAttribute('style', 'fill: var(--bones-flame); fill-opacity: 0.7');
  const door = svgEl(doc, 'path', { d: 'M68 128 L68 98 Q76 90 84 98 L84 128 Z' });
  door.setAttribute('style', 'fill: var(--bones-bg)');
  house.append(wall, roof, tower, bell, window, door);
  svg.append(house);
  return svg;
}

// The small live picture on a Hub door (screens-look Req 3.5): a counter board whose counters tick, or a road with a small ghost running on it. Inline SVG, token
// colours only, decorative (`aria-hidden`). It moves only while motion is allowed (look.css gate); with motion off it is a still picture. It uses no game code.
import type { DoorArt } from '../../types/lesson';
import { svgEl } from '../dom';
import { iconSvg, type IconId } from '../icons';

/** The counters of the board picture that tick (column, row) and the order they tick in; the rest stay still. */
const TICKERS = [0, 1, 2] as const;

function boardArt(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 200 120', class: 'bones-door-art bones-door-art--board', 'aria-hidden': 'true', focusable: 'false' });
  const frame = svgEl(doc, 'rect', { x: '4', y: '4', width: '192', height: '112', rx: '12' });
  frame.setAttribute('style', 'fill: var(--bones-board-dark); stroke: var(--bones-wood-light); stroke-width: 8');
  svg.append(frame);
  const beam = svgEl(doc, 'rect', { x: '8', y: '40', width: '184', height: '6' });
  beam.setAttribute('style', 'fill: var(--bones-bone)');
  for (let c = 0; c < 3; c++) {
    const x = 50 + c * 50;
    const line = svgEl(doc, 'line', { x1: String(x), x2: String(x), y1: '10', y2: '110' });
    line.setAttribute('style', 'stroke: var(--bones-brass); stroke-width: 2');
    svg.append(line);
    const col = svgEl(doc, 'g', { class: 'bones-door-col', 'data-col': String(c) });
    const counter = (y: number, cls: string): SVGElement => {
      const p = svgEl(doc, 'path', { d: `M${x - 18} ${y} L${x - 9} ${y - 7} L${x + 9} ${y - 7} L${x + 18} ${y} L${x + 9} ${y + 7} L${x - 9} ${y + 7} Z`, class: cls });
      p.setAttribute('style', 'fill: var(--bones-accent-warm)');
      return p;
    };
    col.append(counter(22, 'bones-door-counter'));
    for (let k = 0; k < 4; k++) col.append(counter(66 + k * 14, `bones-door-counter${k === 0 && (TICKERS as readonly number[]).includes(c) ? ' bones-door-counter--tick' : ''}`));
    svg.append(col);
  }
  svg.insertBefore(beam, svg.querySelector('.bones-door-col'));
  return svg;
}

function roadArt(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 200 120', class: 'bones-door-art bones-door-art--road', 'aria-hidden': 'true', focusable: 'false' });
  // A road in perspective: three tracks that meet at one vanishing point near the top, split by two dashed lines.
  const vp = { x: 100, y: 6 };
  const road = svgEl(doc, 'path', { d: `M${vp.x} ${vp.y} L194 116 L6 116 Z` });
  road.setAttribute('style', 'fill: var(--bones-board-dark); stroke: var(--bones-border-control); stroke-width: 2');
  svg.append(road);
  for (const x of [68, 132]) {
    const track = svgEl(doc, 'path', { d: `M${vp.x} ${vp.y + 4} L${x} 116`, class: 'bones-door-track' });
    track.setAttribute('style', 'stroke: var(--bones-bone); stroke-width: 2; stroke-dasharray: 7 7');
    svg.append(track);
  }
  // The runner: a small ghost cut out with a white edge, running down the middle track and changing tracks.
  const runner = svgEl(doc, 'g', { class: 'bones-door-runner' });
  const ghost = 'M88 102 L88 82 A12 12 0 0 1 112 82 L112 102 L108 98 L104 102 L100 98 L96 102 L92 98 Z';
  const edge = svgEl(doc, 'path', { d: ghost });
  edge.setAttribute('style', 'fill: var(--bones-bone); stroke: var(--bones-bone); stroke-width: 6; stroke-linejoin: round');
  const body = svgEl(doc, 'path', { d: ghost });
  body.setAttribute('style', 'fill: var(--bones-decor-1)');
  const eyeL = svgEl(doc, 'circle', { cx: '95', cy: '85', r: '2.2' });
  const eyeR = svgEl(doc, 'circle', { cx: '105', cy: '85', r: '2.2' });
  for (const e of [eyeL, eyeR]) e.setAttribute('style', 'fill: var(--bones-on-warm)');
  runner.append(edge, body, eyeL, eyeR);
  svg.append(runner);
  return svg;
}

/** The picture for a door: the board, the road, or the App's plain icon when it asks for neither. */
export function doorArt(doc: Document, art: DoorArt | undefined, icon: IconId): Element {
  if (art === 'board') return boardArt(doc);
  if (art === 'road') return roadArt(doc);
  const i = iconSvg(doc, icon);
  i.classList.add('bones-door-art', 'bones-door-art--icon');
  return i;
}

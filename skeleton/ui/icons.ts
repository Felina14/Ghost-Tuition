import { svgEl } from './dom';

/**
 * The icons an App may name in its manifest (`icon`). The ids name shapes, not Apps (design.md, "Icon set").
 * The Skeleton owns every drawing: an App never supplies SVG.
 */
export const ICON_IDS = ['counters', 'hands', 'pencil', 'dots', 'body', 'mic', 'star', 'spark'] as const;
export type IconId = (typeof ICON_IDS)[number];
export const DEFAULT_ICON: IconId = 'spark';

/** Icons the shell uses itself (controls, calibration rows, badges). An App cannot select these. */
export const UI_ICON_IDS = ['face', 'light', 'camera', 'check', 'warning', 'hourglass', 'plus', 'back', 'pause', 'play', 'voice-on', 'voice-off', 'captions-on', 'captions-off', 'record', 'stop', 'tools', 'tools-open', 'motion-on', 'motion-off', 'info'] as const;
export type UiIconId = (typeof UI_ICON_IDS)[number];

export type AnyIconId = IconId | UiIconId;

type Part = readonly [tag: 'path' | 'circle' | 'rect' | 'line' | 'polyline', attrs: Readonly<Record<string, string>>];
const FILL = { fill: 'currentColor', stroke: 'none' } as const;

/** 24 x 24 drawings. Strokes use `currentColor`, round caps and joins, so they match the rounded theme. */
const PARTS: Readonly<Record<AnyIconId, readonly Part[]>> = {
  counters: [
    ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '3' }],
    ['line', { x1: '3', y1: '9', x2: '21', y2: '9' }],
    ['line', { x1: '8', y1: '4', x2: '8', y2: '20' }],
    ['line', { x1: '16', y1: '4', x2: '16', y2: '20' }],
    ['circle', { cx: '8', cy: '6.5', r: '1.6', ...FILL }],
    ['circle', { cx: '16', cy: '6.5', r: '1.6', ...FILL }],
    ['circle', { cx: '8', cy: '13', r: '1.6', ...FILL }],
    ['circle', { cx: '16', cy: '16', r: '1.6', ...FILL }],
  ],
  hands: [
    ['path', { d: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4.5 14.5a1.6 1.6 0 0 1 2.6-1.8L7 14' }],
  ],
  pencil: [
    ['path', { d: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z' }],
    ['line', { x1: '14', y1: '7', x2: '17', y2: '10' }],
  ],
  dots: [
    ['circle', { cx: '8', cy: '6', r: '2', ...FILL }],
    ['circle', { cx: '16', cy: '6', r: '2', ...FILL }],
    ['circle', { cx: '8', cy: '12', r: '2', ...FILL }],
    ['circle', { cx: '16', cy: '12', r: '2' }],
    ['circle', { cx: '8', cy: '18', r: '2' }],
    ['circle', { cx: '16', cy: '18', r: '2', ...FILL }],
  ],
  body: [
    ['circle', { cx: '12', cy: '5', r: '2.5' }],
    ['path', { d: 'M12 8v7M6 11l6-2 6 2M12 15l-4 6M12 15l4 6' }],
  ],
  mic: [
    ['rect', { x: '9', y: '3', width: '6', height: '11', rx: '3' }],
    ['path', { d: 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6' }],
  ],
  star: [['path', { d: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z' }]],
  spark: [
    ['path', { d: 'M12 3l2 6 6 3-6 3-2 6-2-6-6-3 6-3z' }],
  ],
  face: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['circle', { cx: '9', cy: '10', r: '1', ...FILL }],
    ['circle', { cx: '15', cy: '10', r: '1', ...FILL }],
    ['path', { d: 'M8.5 14.5a4.5 4.5 0 0 0 7 0' }],
  ],
  light: [
    ['path', { d: 'M9 17h6M10 20h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z' }],
  ],
  camera: [
    ['rect', { x: '3', y: '7', width: '18', height: '13', rx: '3' }],
    ['path', { d: 'M8.5 7l1.2-2.5h4.6L15.5 7' }],
    ['circle', { cx: '12', cy: '13.5', r: '3.5' }],
  ],
  check: [['polyline', { points: '5 12.5 10 17.5 19 7.5' }]],
  warning: [
    ['path', { d: 'M12 3.5l9.5 16.5h-19z' }],
    ['line', { x1: '12', y1: '10', x2: '12', y2: '14.5' }],
    ['circle', { cx: '12', cy: '17.2', r: '0.9', ...FILL }],
  ],
  hourglass: [
    ['path', { d: 'M6 3h12M6 21h12M7 3c0 5 3 6 5 9-2 3-5 4-5 9M17 3c0 5-3 6-5 9 2 3 5 4 5 9' }],
  ],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  back: [['path', { d: 'M10 6l-6 6 6 6M4 12h16' }]],
  pause: [
    ['rect', { x: '6', y: '5', width: '4', height: '14', rx: '1.5', ...FILL }],
    ['rect', { x: '14', y: '5', width: '4', height: '14', rx: '1.5', ...FILL }],
  ],
  play: [['path', { d: 'M7 4.5v15l12-7.5z', ...FILL }]],
  info: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['path', { d: 'M12 11v6' }],
    ['circle', { cx: '12', cy: '7.5', r: '1', ...FILL }],
  ],
  'voice-on': [
    ['path', { d: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z' }],
    ['path', { d: 'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11' }],
  ],
  'voice-off': [
    ['path', { d: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z' }],
    ['path', { d: 'M16 9.5l5 5M21 9.5l-5 5' }],
  ],
  'captions-on': [
    ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '3' }],
    ['path', { d: 'M7 11h4M13 11h4M7 15h2M11 15h6' }],
  ],
  'captions-off': [
    ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '3' }],
    ['path', { d: 'M7 11h4M13 11h4M7 15h2M11 15h6' }],
    ['line', { x1: '4', y1: '20', x2: '20', y2: '4' }],
  ],
  tools: [['path', { d: 'M4 7h16M4 12h16M4 17h16' }]],
  'tools-open': [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  'motion-on': [
    ['path', { d: 'M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8z' }],
  ],
  'motion-off': [
    ['path', { d: 'M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8z' }],
    ['line', { x1: '4', y1: '20', x2: '20', y2: '4' }],
  ],
  record: [['circle', { cx: '12', cy: '12', r: '6', ...FILL }]],
  stop: [['rect', { x: '6', y: '6', width: '12', height: '12', rx: '2', ...FILL }]],
};

/**
 * Draws an icon as an inline SVG that uses `currentColor`, scales without blur and is hidden from assistive
 * technology (the control that holds it carries the name). An unknown id (only possible from untyped data, such as a
 * manifest that skipped validation) draws the default icon.
 */
export function iconSvg(doc: Document, id: AnyIconId): SVGSVGElement {
  const parts = Object.hasOwn(PARTS, id) ? PARTS[id] : PARTS[DEFAULT_ICON];
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 24 24', width: '1em', height: '1em', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'bones-icon' });
  for (const [tag, attrs] of parts) svg.append(svgEl(doc, tag, attrs));
  return svg;
}

/** The small skull used as the logo in the top bar. Decorative: the app name beside it is the text. */
export function logoSvg(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 24 24', width: '1.6em', height: '1.6em', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'bones-logo' });
  svg.append(
    svgEl(doc, 'path', { d: 'M12 3a8 8 0 0 0-8 8c0 2.6 1.2 4.4 3 5.6V19a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 17 19v-2.4c1.8-1.2 3-3 3-5.6a8 8 0 0 0-8-8z' }),
    svgEl(doc, 'circle', { cx: '9', cy: '11', r: '1.8', fill: 'currentColor', stroke: 'none' }),
    svgEl(doc, 'circle', { cx: '15', cy: '11', r: '1.8', fill: 'currentColor', stroke: 'none' }),
    svgEl(doc, 'path', { d: 'M10 16.5v2M14 16.5v2' }),
  );
  return svg;
}

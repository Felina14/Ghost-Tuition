// The live preview inside Photo Run's door on the Hub (home-alive Req 5.6). A small version of the game's own look: the filled purple road, its amber
// edges, the white lane dashes and a sticker with its ground shadow, drawn with the game's projection and tokens. The sticker runs, and the Left and Right
// keys, or a tap on the left or right half, change its lane. It is a picture that moves: no game canvas, no scoring, no camera, no sound.
import type { DoorPreview, DoorPreviewFactory, DoorPreviewHost } from '../../skeleton/index';
import { ROAD_DEPTH } from './game/constants';
import { dashPositions } from './draw/bands';
import { DASH_LENGTH_UNITS, DIVIDER_ALPHA, DIVIDER_FAR_PX, DIVIDER_NEAR_PX, HERO_HEIGHT_FRACTION, ROAD_BELOW_BOTTOM, ROAD_EDGE_PX, ROAD_FAR_Z, SHADOW_ALPHA, SHADOW_RX_FRACTION, SHADOW_RY_RATIO } from './draw/constants';
import { depthAtY, edgesAhead, horizonY, playerY, scaleAhead, stickerHeight, xAhead, yAhead } from './draw/road';
import type { Lane } from './game/types';
import { RUN_TOKENS } from './theme';

const NS = 'http://www.w3.org/2000/svg';
/** The preview is a square stage, drawn with the real game's own projection (`draw/road.ts`), so the road, its edges, the dashes and the sticker's shadow look like the game. */
const STAGE = 150;
/** How much smaller the preview's line widths are than the game's, which are in pixels of a stage several times larger. */
const LINE_SCALE = 0.6;
/** How fast the dashes run in the preview, in road units per second. The game starts at 3; the same pace reads as the sticker running. */
const RUN_SPEED = 3;
/** How quickly the sticker slides to its lane: a share of the distance per second. 10 settles in about a third of a second. */
const SLIDE_RATE = 10;
/** Pixels of the sticker's own drawing (its height); it is scaled to the game's hero height. */
const STICKER_DRAWN_HEIGHT = 32;
/** The two lane dividers sit between the lanes, at -0.5 and 0.5. */
const DIVIDERS = [-0.5, 0.5] as const;

/** Pure. One step left (-1) or right (+1), kept to the three lanes. */
export function moveLane(lane: Lane, delta: number): Lane {
  return Math.max(-1, Math.min(1, lane + Math.sign(delta))) as Lane;
}

/** Pure. -1 for a tap on the left half of a box that starts at `left` and is `width` wide, +1 for the right half, 0 when the box has no size. */
export function tapDelta(clientX: number, left: number, width: number): -1 | 0 | 1 {
  if (!(width > 0) || !Number.isFinite(clientX)) return 0;
  return clientX < left + width / 2 ? -1 : 1;
}

/** Pure. The x of a lane (any number, so the eased lane too) at the sticker's line on the preview's stage. */
export function laneX(lane: number): number {
  return xAhead(lane, 0, STAGE);
}

export interface RunPreviewDeps {
  readonly raf: (cb: (t: number) => void) => number;
  readonly caf: (id: number) => void;
}

export interface RunPreview extends DoorPreview {
  lane(): Lane;
  /** True while a frame is scheduled. */
  looping(): boolean;
}

function el(doc: Document, tag: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const e = doc.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

let gradientCount = 0;

export function createRunPreview(host: DoorPreviewHost, deps?: RunPreviewDeps): RunPreview {
  const doc = host.element.ownerDocument;
  const win = doc.defaultView;
  const { raf, caf }: RunPreviewDeps = deps ?? { raf: (cb) => (win ? win.requestAnimationFrame(cb) : 0), caf: (id) => win?.cancelAnimationFrame(id) };
  let lane: Lane = 0;
  let x = laneX(0);
  let frame: number | null = null;
  let last: number | null = null;
  let distance = 0;
  const id = `bones-run-grad-${gradientCount++}`;

  const svg = el(doc, 'svg', { viewBox: `0 0 ${STAGE} ${STAGE}`, class: 'bones-door-art bones-door-art--road', focusable: 'false', style: 'width:100%;height:100%;touch-action:manipulation;cursor:pointer' });
  const yFar = yAhead(ROAD_FAR_Z, STAGE);
  const yNear = ROAD_BELOW_BOTTOM * STAGE;
  const far = edgesAhead(ROAD_FAR_Z, STAGE);
  const near = edgesAhead(depthAtY(yNear, STAGE), STAGE);
  const horizon = horizonY(STAGE);

  // Gradients: the ground from the horizon down, and the road from far to near, in the game's own run tokens.
  const defs = el(doc, 'defs', {});
  const ground = el(doc, 'linearGradient', { id: `${id}-ground`, x1: '0', y1: '0', x2: '0', y2: '1' });
  ground.append(el(doc, 'stop', { offset: '0', style: `stop-color:${RUN_TOKENS['--run-ground-far']}` }), el(doc, 'stop', { offset: '1', style: `stop-color:${RUN_TOKENS['--run-ground-near']}` }));
  const road = el(doc, 'linearGradient', { id: `${id}-road`, gradientUnits: 'userSpaceOnUse', x1: '0', y1: String(yFar), x2: '0', y2: String(yNear) });
  road.append(el(doc, 'stop', { offset: '0', style: `stop-color:${RUN_TOKENS['--run-road-far']}` }), el(doc, 'stop', { offset: '1', style: `stop-color:${RUN_TOKENS['--run-road-near']}` }));
  defs.append(ground, road);
  svg.append(defs);
  svg.append(el(doc, 'rect', { x: '0', y: String(horizon), width: String(STAGE), height: String(STAGE - horizon), fill: `url(#${id}-ground)` }));
  // The road: one filled shape from the far end to below the bottom edge, purple, with amber edges.
  svg.append(el(doc, 'path', { d: `M${far.left} ${yFar} L${far.right} ${yFar} L${near.right} ${yNear} L${near.left} ${yNear} Z`, fill: `url(#${id}-road)`, class: 'bones-run-road' }));
  for (const [x0, x1] of [[far.left, near.left], [far.right, near.right]] as const) {
    svg.append(el(doc, 'path', { d: `M${x0} ${yFar} L${x1} ${yNear}`, class: 'bones-run-edge', style: `fill:none;stroke:var(--bones-accent-warm);stroke-width:${(ROAD_EDGE_PX * LINE_SCALE).toFixed(2)};stroke-linecap:round` }));
  }
  // The lane dividers: white dashes that run toward the player, thicker near it, at the game's opacity.
  const dashes: { line: SVGElement; lane: number; index: number }[] = [];
  for (const dl of DIVIDERS) {
    dashPositions(0).forEach((_z, index) => {
      const line = el(doc, 'line', { class: 'bones-run-dash', style: `stroke:var(--bones-bone);stroke-opacity:${DIVIDER_ALPHA}` });
      svg.append(line);
      dashes.push({ line, lane: dl, index });
    });
  }
  // The sticker with its ground shadow: a dark flat ellipse at its feet first (under the sticker), then the sticker, in the game's proportions.
  const footY = playerY(STAGE);
  const height = stickerHeight(0, STAGE, HERO_HEIGHT_FRACTION);
  const k = height / STICKER_DRAWN_HEIGHT;
  const width = 24 * k;
  const shadowRx = width * SHADOW_RX_FRACTION;
  const shadow = el(doc, 'ellipse', { class: 'bones-run-shadow', rx: shadowRx.toFixed(2), ry: (shadowRx * SHADOW_RY_RATIO).toFixed(2), style: `fill:${RUN_TOKENS['--run-shadow']};fill-opacity:${SHADOW_ALPHA}` });
  svg.append(shadow);
  const shape = 'M-12 0 L-12 -20 A12 12 0 0 1 12 -20 L12 0 L8 -4 L4 0 L0 -4 L-4 0 L-8 -4 Z';
  const sticker = el(doc, 'g', { class: 'bones-run-sticker' });
  sticker.append(
    el(doc, 'path', { d: shape, style: 'fill:var(--bones-bone);stroke:var(--bones-bone);stroke-width:5;stroke-linejoin:round' }),
    el(doc, 'path', { d: shape, style: 'fill:var(--bones-decor-1)' }),
    el(doc, 'circle', { cx: '-5', cy: '-17', r: '2.2', style: 'fill:var(--bones-on-warm)' }),
    el(doc, 'circle', { cx: '5', cy: '-17', r: '2.2', style: 'fill:var(--bones-on-warm)' }),
  );
  svg.append(sticker);
  host.element.append(svg);

  const draw = (bob: number): void => {
    sticker.setAttribute('transform', `translate(${x.toFixed(2)} ${(footY - bob).toFixed(2)}) scale(${k.toFixed(3)})`);
    sticker.setAttribute('data-lane', String(lane));
    shadow.setAttribute('cx', x.toFixed(2));
    shadow.setAttribute('cy', footY.toFixed(2));
    const starts = dashPositions(distance);
    for (const d of dashes) {
      const z0 = starts[d.index] as number;
      const z1 = Math.min(z0 + DASH_LENGTH_UNITS, ROAD_DEPTH);
      const widthPx = (DIVIDER_FAR_PX + (DIVIDER_NEAR_PX - DIVIDER_FAR_PX) * Math.min(1, Math.max(0, scaleAhead(z0)))) * LINE_SCALE;
      d.line.setAttribute('x1', xAhead(d.lane, z0, STAGE).toFixed(2));
      d.line.setAttribute('y1', yAhead(z0, STAGE).toFixed(2));
      d.line.setAttribute('x2', xAhead(d.lane, z1, STAGE).toFixed(2));
      d.line.setAttribute('y2', yAhead(z1, STAGE).toFixed(2));
      d.line.setAttribute('stroke-width', widthPx.toFixed(2));
    }
  };
  draw(0);

  const tick = (t: number): void => {
    frame = null;
    const dt = last === null ? 0 : Math.min(0.1, (t - last) / 1000);
    last = t;
    distance += RUN_SPEED * dt;
    // Slide toward the chosen lane; the hop is the sticker running.
    const target = laneX(lane);
    x += (target - x) * Math.min(1, SLIDE_RATE * dt);
    draw(Math.abs(Math.sin(t / 160)) * 2.5);
    frame = raf(tick);
  };
  const stopLoop = (): void => {
    if (frame !== null) caf(frame);
    frame = null;
    last = null;
  };

  const go = (delta: number): void => {
    lane = moveLane(lane, delta);
    sticker.setAttribute('data-lane', String(lane));
    // Without the loop (motion off, or the door closed) the sticker jumps to its lane.
    if (frame === null) {
      x = laneX(lane);
      draw(0);
    }
  };
  const onKey = (e: Event): void => {
    const k2 = (e as KeyboardEvent).key;
    if (k2 === 'ArrowLeft') go(-1);
    else if (k2 === 'ArrowRight') go(1);
    else return;
    e.preventDefault();
  };
  const onTap = (e: Event): void => {
    const r = svg.getBoundingClientRect();
    const d = tapDelta((e as MouseEvent).clientX, r.left, r.width);
    if (d !== 0) go(d);
  };
  host.element.addEventListener('keydown', onKey);
  svg.addEventListener('click', onTap);

  return {
    start() {
      // The sticker runs only when motion is allowed; otherwise it is a still picture you can still steer.
      if (frame === null && host.motionAllowed()) frame = raf(tick);
    },
    stop: stopLoop,
    dispose() {
      stopLoop();
      host.element.removeEventListener('keydown', onKey);
      svg.removeEventListener('click', onTap);
      svg.remove();
    },
    lane: () => lane,
    looping: () => frame !== null,
  };
}

/** What Photo Run registers as its `doorPreview`. */
export const doorPreview: DoorPreviewFactory = (host) => createRunPreview(host);

// The live preview inside Photo Run's door on the Hub (home-alive Req 5.6). A small three-lane road with a sticker that runs, and the Left and Right
// keys, or a tap on the left or right half, change its lane. It is a picture that moves: no game canvas, no scoring, no camera, no sound.
import type { DoorPreview, DoorPreviewFactory, DoorPreviewHost } from '../../skeleton/index';
import type { Lane } from './game/types';

const NS = 'http://www.w3.org/2000/svg';
/** The picture is 150 by 150, the road narrowing to a point at the top. */
const VANISH = { x: 75, y: 8 };
const ROAD_BOTTOM = { y: 146, half: 71 };
const STICKER_Y = 118;
/** Pixels of road per lane at the bottom edge: a third of the road. */
const LANE_STEP = 46;
/** How fast the dashes run, in units per second, and how fast the sticker slides to its lane, as a share of the distance per second. */
const DASH_SPEED = 60;
const SLIDE_RATE = 10;

/** Pure. One step left (-1) or right (+1), kept to the three lanes. */
export function moveLane(lane: Lane, delta: number): Lane {
  return Math.max(-1, Math.min(1, lane + Math.sign(delta))) as Lane;
}

/** Pure. -1 for a tap on the left half of a box that starts at `left` and is `width` wide, +1 for the right half, 0 when the box has no size. */
export function tapDelta(clientX: number, left: number, width: number): -1 | 0 | 1 {
  if (!(width > 0) || !Number.isFinite(clientX)) return 0;
  return clientX < left + width / 2 ? -1 : 1;
}

/** Pure. The x of the lane's middle at the sticker's height on the perspective road. */
export function laneX(lane: Lane): number {
  return VANISH.x + lane * LANE_STEP * ((STICKER_Y - VANISH.y) / (ROAD_BOTTOM.y - VANISH.y));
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

export function createRunPreview(host: DoorPreviewHost, deps?: RunPreviewDeps): RunPreview {
  const doc = host.element.ownerDocument;
  const win = doc.defaultView;
  const { raf, caf }: RunPreviewDeps = deps ?? { raf: (cb) => (win ? win.requestAnimationFrame(cb) : 0), caf: (id) => win?.cancelAnimationFrame(id) };
  let lane: Lane = 0;
  let x = laneX(0);
  let frame: number | null = null;
  let last: number | null = null;
  let phase = 0;

  const svg = el(doc, 'svg', { viewBox: '0 0 150 150', class: 'bones-door-art bones-door-art--road', focusable: 'false', style: 'width:100%;height:100%;touch-action:manipulation;cursor:pointer' });
  svg.append(el(doc, 'path', { d: `M${VANISH.x} ${VANISH.y} L${VANISH.x + ROAD_BOTTOM.half} ${ROAD_BOTTOM.y} L${VANISH.x - ROAD_BOTTOM.half} ${ROAD_BOTTOM.y} Z`, style: 'fill:var(--bones-board-dark);stroke:var(--bones-border-control);stroke-width:2' }));
  const dashes: SVGElement[] = [-1, 1].map((side) => {
    const d = el(doc, 'path', { d: `M${VANISH.x} ${VANISH.y + 4} L${VANISH.x + (side * LANE_STEP) / 2} ${ROAD_BOTTOM.y}`, class: 'bones-door-lane', style: 'stroke:var(--bones-bone);stroke-width:2;stroke-dasharray:7 7;fill:none' });
    svg.append(d);
    return d;
  });
  // The sticker: a small ghost cut out with a bone-white edge, as on the real road.
  const shape = 'M-12 12 L-12 -8 A12 12 0 0 1 12 -8 L12 12 L8 8 L4 12 L0 8 L-4 12 L-8 8 Z';
  const sticker = el(doc, 'g', { class: 'bones-run-sticker' });
  sticker.append(
    el(doc, 'path', { d: shape, style: 'fill:var(--bones-bone);stroke:var(--bones-bone);stroke-width:6;stroke-linejoin:round' }),
    el(doc, 'path', { d: shape, style: 'fill:var(--bones-decor-1)' }),
    el(doc, 'circle', { cx: '-5', cy: '-5', r: '2.2', style: 'fill:var(--bones-on-warm)' }),
    el(doc, 'circle', { cx: '5', cy: '-5', r: '2.2', style: 'fill:var(--bones-on-warm)' }),
  );
  svg.append(sticker);
  // Which lane is chosen is also written, so it shows without colour (a small marker under the sticker).
  const shadow = el(doc, 'ellipse', { rx: '12', ry: '3', style: 'fill:var(--bones-bone);opacity:0.35' });
  svg.append(shadow);
  host.element.append(svg);

  const draw = (bob: number): void => {
    sticker.setAttribute('transform', `translate(${x.toFixed(2)} ${(STICKER_Y + bob).toFixed(2)})`);
    shadow.setAttribute('cx', x.toFixed(2));
    shadow.setAttribute('cy', String(STICKER_Y + 16));
    sticker.setAttribute('data-lane', String(lane));
    dashes.forEach((d) => d.setAttribute('stroke-dashoffset', String(-phase)));
  };
  draw(0);

  const tick = (t: number): void => {
    frame = null;
    const dt = last === null ? 0 : Math.min(0.1, (t - last) / 1000);
    last = t;
    phase = (phase + DASH_SPEED * dt) % 14;
    // Slide toward the chosen lane; the bob is the sticker running.
    const target = laneX(lane);
    x += (target - x) * Math.min(1, SLIDE_RATE * dt);
    draw(Math.sin(t / 120) * 2);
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
    const k = (e as KeyboardEvent).key;
    if (k === 'ArrowLeft') go(-1);
    else if (k === 'ArrowRight') go(1);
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

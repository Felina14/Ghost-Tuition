import { HOME_FIREFLIES, HOME_LAYER_COUNT, HOME_PUMPKINS, HOME_STAR_MAX, HOME_STAR_MAX_OPACITY } from '../constants';
import { seeded } from '../ambient/sprites';
import { svgEl } from './dom';

/** The five layers of the Home scene, far to near (the brief): stars, moon, far hills, schoolhouse and tree, near ground and fog. */
export const SCENE_LAYER_NAMES = ['stars', 'moon', 'far-hills', 'schoolhouse', 'near-ground'] as const;
export type SceneLayerName = (typeof SCENE_LAYER_NAMES)[number];

export interface SceneLayers {
  /** The scene root: `aria-hidden`, no text, nothing focusable. Its background is the sky gradient. */
  readonly root: HTMLElement;
  /** The five layer SVGs, far to near, in the order of `HOME_LAYER_DEPTHS`. The Home shifts each with `transform`. */
  readonly layers: readonly SVGSVGElement[];
}

type Svg = SVGElement;

/** Fixed seed: the same stars on every visit and in tests. */
const STAR_SEED = 7;
/** The one drawing space of every layer. At 1280x720 it is 1.25 units per pixel. */
const VIEW_W = 1600;
const VIEW_H = 900;

/** A silhouette colour a step lighter than the sky, so the tree, fence and roof read against it. A mix of tokens, never a literal colour. */
const SILHOUETTE = 'color-mix(in srgb, var(--bones-border) 72%, var(--bones-bg))';
/** The id of the soft fog gradient. One per page: the scene is mounted once. */
const FOG_GRADIENT_ID = 'bones-home-fog-gradient';

/** Sets a `style` made of token references only. Colours never appear as literals (theme.md). */
function styled<T extends Svg>(e: T, style: string): T {
  e.setAttribute('style', style);
  return e;
}

function path(doc: Document, d: string, style: string, cls?: string): SVGPathElement {
  return styled(svgEl(doc, 'path', { d, ...(cls ? { class: cls } : {}) }), style);
}

function group(doc: Document, attrs: Readonly<Record<string, string>> = {}, ...kids: Svg[]): SVGGElement {
  const g = svgEl(doc, 'g', attrs);
  g.append(...kids);
  return g;
}

function layerSvg(doc: Document, name: SceneLayerName): SVGSVGElement {
  // `slice` keeps the art filling the screen. `overflow: visible` (home.css) lets a shifted layer keep its edges.
  return svgEl(doc, 'svg', { viewBox: `0 0 ${VIEW_W} ${VIEW_H}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false', class: `bones-home-layer bones-home-layer--${name}`, 'data-layer': name });
}

/** Layer 1: at most `HOME_STAR_MAX` faint stars, a few of which twinkle, and one shooting star now and then. */
function starsLayer(doc: Document): SVGSVGElement {
  const svg = layerSvg(doc, 'stars');
  const rand = seeded(STAR_SEED);
  const stars = group(doc, { class: 'bones-home-stars' });
  const count = Math.min(HOME_STAR_MAX, 56);
  for (let i = 0; i < count; i += 1) {
    const x = -40 + rand() * (VIEW_W + 80);
    const y = rand() * 640;
    const r = 1 + rand() * 1.4;
    // Opacity 0.2 to the cap, never above (theme.md). Every fifth star twinkles, each with its own delay.
    const opacity = 0.2 + rand() * (HOME_STAR_MAX_OPACITY - 0.2);
    const twinkle = i % 5 === 0;
    const delay = twinkle ? `; animation-delay: -${(rand() * 3).toFixed(2)}s` : '';
    stars.append(styled(svgEl(doc, 'circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(2), class: twinkle ? 'bones-home-star bones-home-star--twinkle' : 'bones-home-star' }), `fill: var(--bones-bone); opacity: ${opacity.toFixed(2)}${delay}`));
  }
  // The shooting star: a short streak with a bright head. It crosses the upper sky once per long cycle.
  const streak = group(doc, { class: 'bones-home-shooting' }, styled(svgEl(doc, 'line', { x1: '0', y1: '0', x2: '-90', y2: '-34', 'stroke-width': '2.5', 'stroke-linecap': 'round' }), 'stroke: var(--bones-bone); opacity: 0.5'), styled(svgEl(doc, 'circle', { cx: '0', cy: '0', r: '3' }), 'fill: var(--bones-bone)'));
  svg.append(stars, group(doc, { transform: 'translate(520 150)' }, streak));
  return svg;
}

/** Layer 2: the moon with soft craters and a glow, and one bat that crosses it about every 20 seconds. */
function moonLayer(doc: Document): SVGSVGElement {
  const svg = layerSvg(doc, 'moon');
  const MX = 1412;
  const MY = 175;
  const disc = styled(svgEl(doc, 'circle', { cx: String(MX), cy: String(MY), r: '72', class: 'bones-home-moon' }), 'fill: var(--bones-moon); filter: drop-shadow(var(--bones-glow-bone))');
  const halo = styled(svgEl(doc, 'circle', { cx: String(MX), cy: String(MY), r: '98', class: 'bones-home-moon-glow' }), 'fill: var(--bones-bone); opacity: 0.07');
  const craters = [
    [-26, -22, 15],
    [22, -34, 9],
    [30, 14, 17],
    [-30, 28, 11],
    [2, 2, 7],
  ].map(([dx, dy, r]) => styled(svgEl(doc, 'circle', { cx: String(MX + (dx as number)), cy: String(MY + (dy as number)), r: String(r), class: 'bones-home-crater' }), 'fill: var(--bones-bg-2); opacity: 0.16'));
  // The bat: a small rounded body, two wings, two ears. Its class is animated across the moon; the outer group places it.
  const bodyStyle = 'fill: var(--bones-bg)';
  const bat = group(
    doc,
    { class: 'bones-home-bat' },
    styled(svgEl(doc, 'ellipse', { cx: '0', cy: '0', rx: '9', ry: '7' }), bodyStyle),
    path(doc, 'M-8 -2 C -22 -16 -38 -10 -46 4 C -38 0 -30 2 -24 8 C -20 3 -14 3 -8 5 Z', bodyStyle),
    path(doc, 'M8 -2 C 22 -16 38 -10 46 4 C 38 0 30 2 24 8 C 20 3 14 3 8 5 Z', bodyStyle),
    path(doc, 'M-5 -6 L-4 -14 L0 -7 L4 -14 L5 -6 Z', bodyStyle),
  );
  svg.append(halo, disc, ...craters, group(doc, { transform: `translate(${MX} ${MY - 6})` }, bat));
  return svg;
}

/** Layer 3: two overlapping ranges of far hills. They bleed past the edges so a shifted layer never shows a gap. */
function farHillsLayer(doc: Document): SVGSVGElement {
  const svg = layerSvg(doc, 'far-hills');
  svg.append(
    path(doc, 'M-80 700 C 160 600 380 610 600 680 C 820 740 1000 620 1240 650 C 1400 668 1540 700 1680 676 L1680 980 L-80 980 Z', 'fill: var(--bones-hill-1)', 'bones-home-hill bones-home-hill--far'),
    path(doc, 'M-80 760 C 200 700 420 720 700 760 C 940 794 1160 700 1400 720 C 1520 730 1620 760 1680 750 L1680 980 L-80 980 Z', 'fill: var(--bones-hill-2)', 'bones-home-hill bones-home-hill--mid'),
  );
  return svg;
}

/** The crooked schoolhouse: leaning walls, a tilted roof, a bell tower with a bell, four lit windows that flicker, and a door ajar with light inside. */
function schoolhouse(doc: Document): SVGGElement {
  const wall = 'fill: var(--bones-border)';
  const roof = `fill: ${SILHOUETTE}`;
  const lit = 'fill: var(--bones-flame)';
  const windows = [
    [26, 176],
    [128, 172],
    [30, 232],
    [130, 236],
  ].map(([x, y], i) => styled(svgEl(doc, 'rect', { x: String(x), y: String(y), width: '28', height: '32', rx: '4', class: `bones-home-window bones-home-window--${i + 1}` }), `${lit}; opacity: 0.85${i % 2 === 1 ? '; animation-delay: -0.35s' : ''}`));
  // The door ajar: a dark doorway, a warm sliver of light inside it, and the open leaf seen at an angle.
  const doorway = path(doc, 'M80 296 L80 246 Q99 226 118 246 L118 296 Z', 'fill: var(--bones-bg)', 'bones-home-doorway');
  const sliver = path(doc, 'M96 296 L96 252 Q103 245 110 252 L110 296 Z', 'fill: var(--bones-flame); opacity: 0.55', 'bones-home-doorlight');
  const leaf = path(doc, 'M118 246 L140 254 L140 296 L118 296 Z', `fill: ${SILHOUETTE}`, 'bones-home-doorleaf');
  const bell = path(doc, 'M84 70 Q92 48 100 70 Z', 'fill: var(--bones-brass)', 'bones-home-bell');
  const house = group(
    doc,
    { class: 'bones-home-schoolhouse', transform: `rotate(${HOUSE_ROTATE_DEG} ${HOUSE_ROTATE_ORIGIN.x} ${HOUSE_ROTATE_ORIGIN.y}) skewX(${HOUSE_SKEW_DEG})` },
    path(doc, 'M8 300 L14 160 L176 150 L184 300 Z', wall, 'bones-home-wall'),
    path(doc, 'M-4 166 L96 84 L196 156 Z', roof, 'bones-home-roof'),
    path(doc, 'M66 100 L68 36 L116 32 L118 96 Z', wall, 'bones-home-tower'),
    path(doc, 'M58 40 L92 -12 L128 34 Z', roof, 'bones-home-tower-roof'),
    path(doc, 'M76 70 L76 52 Q92 38 108 52 L108 70 Z', 'fill: var(--bones-bg)', 'bones-home-belfry'),
    bell,
    ...windows,
    doorway,
    sliver,
    leaf,
  );
  // Larger than the old 120 px schoolhouse (about 190 px wide at 1280x720), standing on the ground left of Bones.
  return group(doc, { transform: `translate(${SCHOOL_TRANSLATE.x} ${SCHOOL_TRANSLATE.y}) scale(${SCHOOL_SCALE})` }, house);
}

/** The bare twisted tree on the right: a bent trunk and thin branches, in one silhouette colour. */
function tree(doc: Document): SVGGElement {
  const fill = `fill: ${SILHOUETTE}`;
  const stroke = `fill: none; stroke: ${SILHOUETTE}; stroke-linecap: round`;
  const branches = [
    ['M52 236 C 20 214 -20 224 -64 172', '7'],
    ['M44 150 C 10 122 -12 92 -52 82', '6'],
    ['M58 124 C 92 92 100 64 132 40', '6'],
    ['M64 206 C 104 196 124 172 152 150', '5'],
    ['M-30 198 C -44 182 -50 160 -42 140', '3'],
    ['M104 76 C 118 70 128 60 134 48', '3'],
  ].map(([d, w]) => styled(svgEl(doc, 'path', { d: d as string, 'stroke-width': w as string, class: 'bones-home-branch' }), stroke));
  const trunk = path(doc, 'M56 410 C 36 336 82 304 52 236 C 32 186 62 154 42 92 L 55 90 C 82 154 56 190 76 238 C 108 306 70 340 96 410 Z', fill, 'bones-home-trunk');
  return group(doc, { class: 'bones-home-tree', transform: 'translate(1440 250) scale(1.45)' }, trunk, ...branches);
}

/** Layer 4: the schoolhouse and the tree. */
function schoolLayer(doc: Document): SVGSVGElement {
  const svg = layerSvg(doc, 'schoolhouse');
  svg.append(schoolhouse(doc), tree(doc));
  return svg;
}

/** A glowing pumpkin: three lobes, a stem, and a carved face lit from inside. The glow blur is under `HOME_GLOW_BLUR_MAX_PX`. */
function pumpkin(doc: Document, cx: number, cy: number, r: number): SVGGElement {
  const body = 'fill: var(--bones-pumpkin)';
  const lit = 'fill: var(--bones-flame)';
  return group(
    doc,
    { class: 'bones-home-pumpkin', transform: `translate(${cx} ${cy}) scale(${(r / 30).toFixed(3)})` },
    // A warm halo behind the lobes, invisible until the pointer is over the pumpkin (home.css), so the hover is a shape as well as a brighter glow.
    styled(svgEl(doc, 'ellipse', { cx: '0', cy: '0', rx: '46', ry: '48', class: 'bones-home-pumpkin-halo' }), 'fill: var(--bones-flame); opacity: 0'),
    styled(svgEl(doc, 'ellipse', { cx: '-16', cy: '0', rx: '18', ry: '26', class: 'bones-home-pumpkin-lobe' }), body),
    styled(svgEl(doc, 'ellipse', { cx: '16', cy: '0', rx: '18', ry: '26', class: 'bones-home-pumpkin-lobe' }), body),
    styled(svgEl(doc, 'ellipse', { cx: '0', cy: '0', rx: '20', ry: '28', class: 'bones-home-pumpkin-lobe' }), body),
    path(doc, 'M-3 -28 Q-2 -40 6 -40 L8 -34 Q2 -34 3 -28 Z', 'fill: var(--bones-brass)', 'bones-home-pumpkin-stem'),
    path(doc, 'M-16 -8 L-8 -8 L-12 -16 Z M8 -8 L16 -8 L12 -16 Z', lit, 'bones-home-pumpkin-eye'),
    path(doc, 'M-14 6 Q0 20 14 6 L10 4 L6 10 L0 6 L-6 10 L-10 4 Z', lit, 'bones-home-pumpkin-mouth'),
  );
}

/** A leaning gravestone: a rounded top and a crack. No text on it. */
function gravestone(doc: Document, x: number, base: number, lean: number): SVGGElement {
  return group(
    doc,
    { class: 'bones-home-gravestone', transform: `translate(${x} ${base}) rotate(${lean})` },
    path(doc, 'M-24 0 L-24 -52 Q-24 -80 0 -80 Q24 -80 24 -52 L24 0 Z', 'fill: var(--bones-border)'),
    path(doc, 'M-6 -66 L2 -52 L-4 -40', 'fill: none; stroke: var(--bones-hill-2); stroke-width: 3; stroke-linecap: round'),
  );
}

/** A fence that leans: pointed posts at slightly different angles and two sagging rails. */
function fence(doc: Document, x0: number, y: number, posts: number): SVGGElement {
  const wood = `fill: ${SILHOUETTE}`;
  const rail = `fill: none; stroke: ${SILHOUETTE}; stroke-linecap: round`;
  const g = group(doc, { class: 'bones-home-fence' });
  const step = 46;
  const mid = x0 + (posts * step) / 2;
  const end = x0 + posts * step;
  g.append(
    styled(svgEl(doc, 'path', { d: `M${x0 - 10} ${y - 38} Q ${mid} ${y - 30} ${end} ${y - 42}`, 'stroke-width': '7', class: 'bones-home-rail' }), rail),
    styled(svgEl(doc, 'path', { d: `M${x0 - 10} ${y - 16} Q ${mid} ${y - 8} ${end} ${y - 22}`, 'stroke-width': '7', class: 'bones-home-rail' }), rail),
  );
  for (let i = 0; i < posts; i += 1) {
    // A deterministic lean of -7 to 7 degrees, so the fence is crooked the same way every time.
    const lean = ((i * 5) % 15) - 7;
    g.append(group(doc, { transform: `translate(${x0 + i * step} ${y}) rotate(${lean})` }, path(doc, 'M-9 0 L-9 -58 L0 -72 L9 -58 L9 0 Z', wood, 'bones-home-post')));
  }
  return g;
}

/** Layer 5: the ground, the fence, two gravestones, the pumpkins, two bands of drifting fog and a few fireflies. */
function nearLayer(doc: Document): SVGSVGElement {
  const svg = layerSvg(doc, 'near-ground');
  const ground = path(doc, 'M-80 806 C 260 786 600 818 900 796 C 1180 778 1420 808 1680 790 L1680 980 L-80 980 Z', 'fill: var(--bones-hill-2)', 'bones-home-ground');
  // Fog is a soft gradient (bone colour fading to nothing at the edge), so it has no hard outline.
  const defs = svgEl(doc, 'defs');
  const grad = svgEl(doc, 'radialGradient', { id: FOG_GRADIENT_ID });
  grad.append(styled(svgEl(doc, 'stop', { offset: '0' }), 'stop-color: var(--bones-bone); stop-opacity: 0.16'), styled(svgEl(doc, 'stop', { offset: '1' }), 'stop-color: var(--bones-bone); stop-opacity: 0'));
  defs.append(grad);
  const fogStyle = `fill: url(#${FOG_GRADIENT_ID})`;
  const fogA = styled(svgEl(doc, 'ellipse', { cx: '420', cy: '790', rx: '560', ry: '46', class: 'bones-home-fog bones-home-fog--a' }), fogStyle);
  const fogB = styled(svgEl(doc, 'ellipse', { cx: '1180', cy: '830', rx: '520', ry: '40', class: 'bones-home-fog bones-home-fog--b' }), fogStyle);
  const spots: readonly (readonly [number, number, number])[] = [
    [190, 846, 30],
    [560, 862, 26],
    [930, 852, 32],
    [1260, 860, 24],
  ];
  const pumpkins = spots.slice(0, HOME_PUMPKINS).map(([x, y, r]) => pumpkin(doc, x, y, r));
  const stones = [gravestone(doc, 1336, 812, -4), gravestone(doc, 1410, 818, 5)];
  const flies: readonly (readonly [number, number])[] = [
    [400, 722],
    [980, 700],
    [1250, 770],
    [120, 690],
    [720, 838],
  ];
  const fireflies = flies.slice(0, HOME_FIREFLIES).map(([x, y], i) => styled(svgEl(doc, 'circle', { cx: String(x), cy: String(y), r: '3.5', class: `bones-home-firefly bones-home-firefly--${i + 1}` }), `fill: var(--bones-flame); animation-delay: -${i * 1.3}s`));
  svg.append(defs, ground, fence(doc, 560, 800, 8), ...stones, fogA, fogB, ...pumpkins, ...fireflies);
  return svg;
}

/**
 * The Home scene (home-alive Req 1, 2): five inline SVG layers, far to near, over a sky that runs from deep violet to near black. All art is original and
 * uses tokens only. Everything is decorative: `aria-hidden`, no text, nothing focusable. The Home shifts each layer with `transform` (parallax);
 * the loops (twinkle, shooting star, fog, flicker, bat, fireflies) are in `home.css` and run only while motion is on.
 */
export function sceneLayers(doc: Document): SceneLayers {
  const root = doc.createElement('div');
  root.className = 'bones-home-scene';
  root.setAttribute('aria-hidden', 'true');
  const layers = [starsLayer(doc), moonLayer(doc), farHillsLayer(doc), schoolLayer(doc), nearLayer(doc)];
  if (layers.length !== HOME_LAYER_COUNT) throw new Error('The Home scene must have five layers');
  root.append(...layers);
  return { root, layers };
}

/** The schoolhouse group's transforms, as the layer applies them: translate, scale, then (inside) rotate and skew. Kept in one place so the bell's position follows the drawing. */
const SCHOOL_TRANSLATE = { x: 40, y: 462 };
const SCHOOL_SCALE = 1.15;
const HOUSE_ROTATE_DEG = -4;
const HOUSE_ROTATE_ORIGIN = { x: 90, y: 300 };
const HOUSE_SKEW_DEG = -3;
/** Where the bell is drawn inside the house, before the transforms (the middle of its path). */
const BELL_LOCAL = { x: 92, y: 62 };

/** Pure. The centre of the bell in the scene's drawing space (1600 by 900), after the schoolhouse's own lean, rotation and scale. */
export function bellCentre(): { x: number; y: number } {
  const rad = (d: number): number => (d * Math.PI) / 180;
  // SVG applies "rotate(...) skewX(...)" right to left: skew first, then rotate about the origin.
  const skewedX = BELL_LOCAL.x + Math.tan(rad(HOUSE_SKEW_DEG)) * BELL_LOCAL.y;
  const dx = skewedX - HOUSE_ROTATE_ORIGIN.x;
  const dy = BELL_LOCAL.y - HOUSE_ROTATE_ORIGIN.y;
  const cos = Math.cos(rad(HOUSE_ROTATE_DEG));
  const sin = Math.sin(rad(HOUSE_ROTATE_DEG));
  const rx = HOUSE_ROTATE_ORIGIN.x + dx * cos - dy * sin;
  const ry = HOUSE_ROTATE_ORIGIN.y + dx * sin + dy * cos;
  return { x: SCHOOL_TRANSLATE.x + rx * SCHOOL_SCALE, y: SCHOOL_TRANSLATE.y + ry * SCHOOL_SCALE };
}

/**
 * Pure. Where a point of the drawing space lands on a screen of `vw` by `vh` px, for `preserveAspectRatio="xMidYMax slice"`:
 * the drawing is scaled to cover the screen, centred across and sat on the bottom edge.
 */
export function sliceToScreen(point: { x: number; y: number }, vw: number, vh: number): { x: number; y: number } {
  const scale = Math.max(vw / VIEW_W, vh / VIEW_H);
  return { x: (vw - VIEW_W * scale) / 2 + point.x * scale, y: vh - VIEW_H * scale + point.y * scale };
}

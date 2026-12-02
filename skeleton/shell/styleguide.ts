/// <reference types="vite/client" />
import { ambientLayer, type FrameHost } from '../ambient/layer';
import { createMotionStore } from '../ambient/motion';
import { leanLayout } from '../stage/leanLayout';
import { leanFrame, type LeanFrame } from '../ui/components/leanFrame';
import { sceneSvg, schoolhouseSvg } from '../ui/scene';
import { iconSvg } from '../ui/icons';
import { FOOTER_LINE } from './home';
import { calibrationChecklist } from '../ui/components/checklist';
import { bonesSvg } from '../ui/characters/bones';
import { EXPRESSIONS, type Expression } from '../ui/characters/expression';
import { ghostSvg } from '../ui/characters/ghost';
import { button } from '../ui/components/button';
import { renderBoard } from '../board/render';
import { DEFAULT_LOOK_COLORS } from '../board/draw';
import { drawHand, type HandDraw2D } from '../demo/handOverlay';
import { doorArt } from '../ui/components/doorArt';
import { popBanner } from '../ui/components/popBanner';
import type { BoardState } from '../board/types';
import { speechBubble } from '../ui/components/bubble';
import { appCard, authorCard } from '../ui/components/card';
import { pauseBanner } from '../ui/components/banner';
import { pausedOverlay } from '../ui/components/overlay';
import { panel } from '../ui/components/panel';
import { cameraPlaceholder } from '../ui/components/preview';
import { stage } from '../ui/components/stage';
import { PRODUCT_NAME, topBar } from '../ui/components/topbar';
import { contrast, parseTokens } from '../ui/contrast';
import { h } from '../ui/dom';
import { injectFonts } from '../ui/fonts';
import tokensCss from '../ui/tokens.css?raw';

/** The section headings, in page order. Tests check every one exists. */
export const STYLEGUIDE_SECTIONS = [
  'Colour tokens',
  'Other tokens',
  'Type',
  'Spacing and radius',
  'Shadows and glow',
  'Buttons',
  'Top bar',
  'Panels',
  'Speech bubble',
  'Bones',
  'Ghost',
  'Calibration checklist',
  'Paused card',
  'Pause banner',
  'Cards',
  'Hub scene and doors',
  'Feedback and demonstration',
  'Counter board',
  'Lean screen',
  'Corner camera',
  'Ghosts',
] as const;

export const STYLEGUIDE_TITLE = `${PRODUCT_NAME} styleguide`;

/** Generic sample words. The styleguide names no App (Req 19.3). */
const SAMPLE = {
  title: 'Sample lesson',
  line: 'A short line that says what you will practise.',
  audience: 'For anyone who wants to try',
  latin: 'Free after-school lessons from a skeleton who never goes home.',
  tamil: 'வணக்கம்! நாம் சேர்ந்து கற்போம்.',
  tamilLetters: 'அ ஆ இ ஈ உ ஊ எ ஏ',
  prompt: 'Watch me first, then copy me.',
} as const;

const HEX = /^#[0-9a-f]{6}$/i;
/** Values longer than this are shortened in the table (the full value is in the cell's title). */
const MAX_VALUE_CHARS = 72;

export interface TokenRow {
  readonly name: string;
  readonly value: string;
  /** Contrast on the page background and on the panel, for `#rrggbb` colours only. */
  readonly onBg: number | null;
  readonly onPanel: number | null;
}

/**
 * Every token declared in `tokens.css`, with its live value (from the page's computed style, falling back to the
 * declared value where the stylesheet is not applied, as in tests) and its contrast on the two backgrounds (pure).
 */
export function tokenRows(read: (name: string) => string): TokenRow[] {
  const declared = parseTokens(tokensCss);
  const value = (name: string): string => read(name).trim() || (declared.get(name) ?? '');
  const bg = value('--bones-bg');
  const panelBg = value('--bones-surface');
  return [...declared.keys()].map((name) => {
    const v = value(name);
    const colour = HEX.test(v) && HEX.test(bg) && HEX.test(panelBg);
    return { name, value: v, onBg: colour ? contrast(v, bg) : null, onPanel: colour ? contrast(v, panelBg) : null };
  });
}

const isColour = (row: TokenRow): boolean => row.onBg !== null || /^(rgb|rgba|hsl|hsla)\(/.test(row.value);

export interface StyleguidePage {
  readonly element: HTMLElement;
  destroy(): void;
}

function section(doc: Document, title: string): { readonly element: HTMLElement; readonly body: HTMLElement } {
  const id = `bones-sg-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const element = h(doc, 'section', 'bones-sg-section');
  element.setAttribute('aria-labelledby', id);
  const heading = h(doc, 'h2', 'bones-sg-heading', title);
  heading.id = id;
  const body = h(doc, 'div', 'bones-sg-body');
  element.append(heading, body);
  return { element, body };
}

function tokenTable(doc: Document, rows: readonly TokenRow[], caption: string, swatches: boolean): HTMLTableElement {
  const table = h(doc, 'table', 'bones-sg-table');
  table.append(h(doc, 'caption', 'bones-sr-only', caption));
  const head = h(doc, 'tr');
  for (const c of swatches ? ['Swatch', 'Token', 'Value', 'On background', 'On panel'] : ['Token', 'Value']) {
    const th = h(doc, 'th', undefined, c);
    th.scope = 'col';
    head.append(th);
  }
  const thead = h(doc, 'thead');
  thead.append(head);
  const tbody = h(doc, 'tbody');
  for (const r of rows) {
    const tr = h(doc, 'tr');
    tr.dataset['token'] = r.name;
    if (swatches) {
      const sw = h(doc, 'td');
      const chip = h(doc, 'span', 'bones-sg-swatch');
      chip.setAttribute('aria-hidden', 'true');
      chip.style.background = `var(${r.name})`; // the token itself, never a literal colour
      sw.append(chip);
      tr.append(sw);
    }
    const name = h(doc, 'th');
    name.scope = 'row';
    name.append(h(doc, 'code', undefined, r.name));
    const value = h(doc, 'td');
    const shown = r.value.length > MAX_VALUE_CHARS ? `${r.value.slice(0, MAX_VALUE_CHARS - 1)}…` : r.value;
    const code = h(doc, 'code', undefined, shown);
    if (shown !== r.value) code.title = r.value;
    value.append(code);
    tr.append(name, value);
    if (swatches) {
      for (const ratio of [r.onBg, r.onPanel]) tr.append(h(doc, 'td', 'bones-sg-ratio', ratio === null ? 'n/a' : `${ratio.toFixed(1)}:1`));
    }
    tbody.append(tr);
  }
  table.append(thead, tbody);
  return table;
}

function figure(doc: Document, art: Element, caption: string): HTMLElement {
  const f = h(doc, 'figure', 'bones-sg-figure');
  f.append(art, h(doc, 'figcaption', undefined, caption));
  return f;
}

/** The size of a ghost sample box and the work area ghosts keep out of (fixed sample data, in px). */
const GHOST_BOX = { w: 480, h: 200, work: { x: 120, y: 50, w: 240, h: 100 } } as const;

/** Diagram scale: a quarter, so a 1280 wide screen is a 320 wide picture. */
const DIAGRAM_SCALE = 0.25;

/**
 * The pure layout of one viewport as a picture (lean-ui Req 8.1): each slot is a box at its scaled place, and a list says the same in words, so the
 * picture is never the only way to read it.
 */
function layoutDiagram(doc: Document, vw: number, vh: number): HTMLElement {
  const l = leanLayout({ vw, vh, airOn: true });
  const entries: ReadonlyArray<readonly [string, { x: number; y: number; w: number; h: number }]> = [
    ['Top bar', l.bar],
    ['Work area', l.work],
    ['Bones', l.teacher],
    ['Bubble', l.bubble],
    ['Result feedback', l.feedback],
    ['Ask control', l.ask],
    ['Primary action', l.action],
    ...(l.camera ? ([['Corner camera', l.camera]] as const) : []),
    ['Tools tray (when open)', l.tray],
  ];
  const frame = h(doc, 'div', 'bones-sg-box-frame bones-sg-diagram');
  frame.style.width = `${Math.round(vw * DIAGRAM_SCALE)}px`;
  frame.style.height = `${Math.round(vh * DIAGRAM_SCALE)}px`;
  frame.setAttribute('aria-hidden', 'true'); // the list below says the same
  for (const [name, r] of entries) {
    const box = h(doc, 'div', `bones-sg-rect${name.startsWith('Tools') ? ' bones-sg-rect--tray' : ''}`);
    box.style.left = `${Math.round(r.x * DIAGRAM_SCALE)}px`;
    box.style.top = `${Math.round(r.y * DIAGRAM_SCALE)}px`;
    box.style.width = `${Math.max(1, Math.round(r.w * DIAGRAM_SCALE))}px`;
    box.style.height = `${Math.max(1, Math.round(r.h * DIAGRAM_SCALE))}px`;
    if (r.h * DIAGRAM_SCALE >= 20 && r.w * DIAGRAM_SCALE >= 60) box.textContent = name;
    frame.append(box);
  }
  const words = h(doc, 'ul', 'bones-sg-legend');
  for (const [name, r] of entries) words.append(h(doc, 'li', undefined, `${name}: ${Math.round(r.w)} by ${Math.round(r.h)} at ${Math.round(r.x)}, ${Math.round(r.y)}`));
  const f = h(doc, 'figure', 'bones-sg-figure');
  f.append(frame, h(doc, 'figcaption', undefined, `Layout at ${vw} by ${vh} pixels, ${l.wide ? 'Bones beside the work' : 'Bones below the work'}, with Air mode on.`), words);
  return f;
}

const EXPRESSION_NAMES: Readonly<Record<Expression, string>> = { happy: 'Happy', thinking: 'Thinking', cheering: 'Cheering' };

/**
 * The `/styleguide` page (visual-design Req 19): every token and every shared component, drawn with the same
 * builders the real screens use. It needs no camera, microphone, relay or network (the fonts fall back), it uses
 * generic sample words only, and its paused card is an inline sample that does not trap focus.
 */
export function renderStyleguide(doc: Document, root: HTMLElement, opts: { readonly fonts?: boolean } = {}): StyleguidePage {
  if (opts.fonts !== false) injectFonts(doc);
  root.replaceChildren();
  const view = doc.defaultView;
  const style = view?.getComputedStyle ? view.getComputedStyle(doc.documentElement) : null;
  const rows = tokenRows((name) => style?.getPropertyValue(name) ?? '');
  const reduced = view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const noop = (): void => undefined;

  const s = stage(doc, { view: 'styleguide' });
  s.header.append(topBar(doc, { appName: STYLEGUIDE_TITLE, controls: [] }).element);
  const intro = h(doc, 'div', 'bones-sg-intro');
  const title = h(doc, 'h1', 'bones-hero-title', STYLEGUIDE_TITLE);
  title.tabIndex = -1;
  title.id = 'bones-sg-title';
  s.main.setAttribute('aria-labelledby', title.id);
  const back = h(doc, 'a', 'bones-sg-back', 'Back to the app');
  back.href = '#/';
  intro.append(title, h(doc, 'p', 'bones-notice', 'Every design token and shared component, live. Nothing here uses the camera, the microphone or the network.'), back);
  s.main.append(intro);
  const add = (t: (typeof STYLEGUIDE_SECTIONS)[number]): HTMLElement => {
    const sec = section(doc, t);
    s.main.append(sec.element);
    return sec.body;
  };

  // Tokens.
  add('Colour tokens').append(tokenTable(doc, rows.filter(isColour), 'Colour tokens with contrast on the page background and on a panel', true));
  add('Other tokens').append(tokenTable(doc, rows.filter((r) => !isColour(r)), 'Spacing, radius, shadow, font, motion and background tokens', false));

  // Type.
  const type = add('Type');
  const scale: readonly [string, string][] = [
    ['bones-sg-type-xl', 'Display, 40px'],
    ['bones-sg-type-lg', 'Display, 28px'],
    ['bones-sg-type-md', 'Display, 22px'],
    ['bones-sg-type-body', 'Body, 16px'],
  ];
  for (const [cls, label] of scale) {
    const row = h(doc, 'div', 'bones-sg-type-row');
    row.append(h(doc, 'span', 'bones-sg-label', label));
    const latin = h(doc, 'p', cls, SAMPLE.latin);
    latin.lang = 'en';
    const tamil = h(doc, 'p', cls, SAMPLE.tamil);
    tamil.lang = 'ta';
    row.append(latin, tamil);
    type.append(row);
  }
  const letters = h(doc, 'p', 'bones-sg-type-lg', SAMPLE.tamilLetters);
  letters.lang = 'ta';
  type.append(letters);

  // Spacing and radius.
  const space = add('Spacing and radius');
  const bars = h(doc, 'ul', 'bones-sg-bars');
  for (let i = 1; i <= 6; i++) {
    const li = h(doc, 'li');
    const bar = h(doc, 'span', 'bones-sg-bar');
    bar.style.width = `var(--bones-space-${i})`;
    bar.setAttribute('aria-hidden', 'true');
    li.append(bar, h(doc, 'code', undefined, `--bones-space-${i}`));
    bars.append(li);
  }
  const radii = h(doc, 'ul', 'bones-sg-boxes');
  for (const r of ['sm', 'md', 'lg', 'pill']) {
    const li = h(doc, 'li');
    const box = h(doc, 'span', 'bones-sg-box');
    box.style.borderRadius = `var(--bones-radius-${r})`;
    box.setAttribute('aria-hidden', 'true');
    li.append(box, h(doc, 'code', undefined, `--bones-radius-${r}`));
    radii.append(li);
  }
  space.append(bars, radii);

  // Shadows and glow.
  const shadows = h(doc, 'ul', 'bones-sg-boxes');
  for (const t of ['--bones-shadow-soft', '--bones-glow-success', '--bones-glow-bone']) {
    const li = h(doc, 'li');
    const box = h(doc, 'span', 'bones-sg-box bones-sg-box--panel');
    box.style.boxShadow = `var(${t})`;
    box.setAttribute('aria-hidden', 'true');
    li.append(box, h(doc, 'code', undefined, t));
    shadows.append(li);
  }
  add('Shadows and glow').append(shadows);

  // Buttons.
  const buttons = h(doc, 'div', 'bones-actions');
  const focusSample = button(doc, { label: 'Focus ring', variant: 'secondary' });
  focusSample.classList.add('bones-sg-focus');
  buttons.append(
    button(doc, { label: 'Primary', variant: 'primary', onClick: noop }),
    button(doc, { label: 'Secondary', variant: 'secondary', onClick: noop }),
    button(doc, { label: 'Pause', variant: 'icon', icon: 'pause', onClick: noop }),
    button(doc, { label: 'Next', variant: 'primary', disabled: true, disabledReason: 'Finish this step first' }),
    focusSample,
  );
  add('Buttons').append(buttons);

  // Top bar.
  const bar = topBar(doc, {
    appName: SAMPLE.title,
    controls: [
      { id: 'voice', label: 'Voice', icon: 'voice-on', offIcon: 'voice-off', pressed: true, onClick: () => bar.setPressed('voice', bar.control('voice')?.getAttribute('aria-pressed') !== 'true') },
      { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: false, onClick: () => bar.setPressed('captions', bar.control('captions')?.getAttribute('aria-pressed') !== 'true') },
      { id: 'pause', label: 'Pause', icon: 'pause', onClick: noop },
      { id: 'back', label: 'Back to home', icon: 'back', onClick: noop },
    ],
  });
  add('Top bar').append(bar.element);

  // Panels.
  const panels = h(doc, 'div', 'bones-main--panels');
  const demo = panel(doc, { title: 'Bones shows you', titleId: 'bones-sg-demo' });
  demo.body.append(bonesSvg(doc, { expression: 'happy', size: 160, waving: true, reducedMotion: reduced }));
  const you = panel(doc, { title: 'You', titleId: 'bones-sg-you', tone: 'learner' });
  const stack = h(doc, 'div', 'bones-you-stack');
  stack.append(cameraPlaceholder(doc, 'The camera image and your glowing skeleton appear here.'));
  you.body.append(stack);
  panels.append(demo.element, you.element);
  add('Panels').append(panels);

  // Speech bubble.
  const bubble = speechBubble(doc, { character: bonesSvg(doc, { expression: 'happy', size: 64, reducedMotion: reduced }), coachName: 'Bones' });
  bubble.setText(SAMPLE.prompt);
  bubble.setLive('off'); // a sample, not a live prompt
  add('Speech bubble').append(bubble.element);

  // Characters.
  const bonesRow = h(doc, 'div', 'bones-sg-figures');
  for (const e of EXPRESSIONS) bonesRow.append(figure(doc, bonesSvg(doc, { expression: e, size: 140, waving: e === 'happy', reducedMotion: reduced }), EXPRESSION_NAMES[e]));
  add('Bones').append(bonesRow);
  const ghostRow = h(doc, 'div', 'bones-sg-figures');
  for (const e of EXPRESSIONS) ghostRow.append(figure(doc, ghostSvg(doc, { expression: e, size: 140, reducedMotion: reduced }), EXPRESSION_NAMES[e]));
  add('Ghost').append(ghostRow);

  // Calibration checklist.
  add('Calibration checklist').append(
    calibrationChecklist(doc, 'Sample calibration steps', [
      { key: 'camera', icon: 'camera', label: 'Camera on', status: 'done' },
      { key: 'body', icon: 'body', label: 'Shoulders in the picture', status: 'attention', hint: 'Step back so I can see your elbows.' },
      { key: 'light', icon: 'light', label: 'Enough light', status: 'waiting' },
    ]).element,
  );

  // Paused card: an inline sample with no backdrop, no modal flag and no focus trap.
  const paused = pausedOverlay(doc, { onResume: noop, reducedMotion: () => reduced, inline: true });
  add('Paused card').append(paused.element);

  // Pause banner: the compact tracking-loss notice, shown open inside a box that stands in for the camera and skeleton stack.
  const bannerHost = h(doc, 'div', 'bones-sg-banner-host');
  const banner = pauseBanner(doc, { reducedMotion: () => reduced });
  bannerHost.append(banner.element);
  banner.show('I lost your right hand. Hold it up in front of the camera.');
  add('Pause banner').append(bannerHost);

  // Cards.
  const grid = h(doc, 'ul', 'bones-card-grid');
  const one = h(doc, 'li');
  one.append(appCard(doc, { title: SAMPLE.title, description: SAMPLE.line, audience: SAMPLE.audience, icon: 'star', onStart: noop }));
  const two = h(doc, 'li');
  two.append(authorCard(doc, { onOpen: noop }));
  grid.append(one, two);
  add('Cards').append(grid);

  // Hub scene and doors (screens-look Req 3): the night scene with the crooked schoolhouse, and two sample doors with the two live pictures. The one
  // disclaimer is in the info sheet on the Hub, so it is not here. No App names.
  const hub = h(doc, 'div', 'bones-sg-box-frame bones-sg-scene-box');
  hub.append(sceneSvg(doc));
  const hubInner = h(doc, 'div', 'bones-sg-box-inner');
  const doors = h(doc, 'ul', 'bones-hub-doors bones-sg-doors');
  for (const [title, art] of [[SAMPLE.title, 'board'], ['Sample game', 'road']] as const) {
    const li = h(doc, 'li', 'bones-sg-door');
    li.style.width = '360px';
    li.style.maxWidth = '100%';
    li.style.height = '300px';
    const door = h(doc, 'a', 'bones-door');
    (door as HTMLAnchorElement).href = '#/styleguide';
    const inside = h(doc, 'span', 'bones-door-inside');
    const pic = h(doc, 'span', 'bones-door-pic');
    pic.append(doorArt(doc, art, 'star'));
    inside.append(pic);
    door.append(inside, h(doc, 'span', 'bones-door-title bones-door-plaque', title));
    li.append(door);
    doors.append(li);
  }
  const school = h(doc, 'div', 'bones-sg-school');
  school.setAttribute('aria-hidden', 'true');
  school.style.width = '120px';
  school.style.height = '130px';
  school.append(schoolhouseSvg(doc));
  hubInner.append(school, doors);
  hub.append(hubInner);
  add('Hub scene and doors').append(hub);

  // The Look bar board's feedback: the "Correct!" banner (no sparks here, it is a still sample) and the translucent bone hand of the demonstration.
  const feedback = add('Feedback and demonstration');
  const bannerBox = h(doc, 'div', 'bones-sg-box-frame bones-lean--look');
  bannerBox.style.position = 'relative';
  bannerBox.style.height = '120px';
  const correct = popBanner(doc, () => () => undefined);
  correct.show('Correct!', false);
  bannerBox.append(correct.element);
  feedback.append(figure(doc, bannerBox, 'A correct answer: the banner, with a check icon and the word. With motion on it pops and has a few sparks.'));
  const handBox = h(doc, 'div', 'bones-sg-box-frame');
  const handCanvas = doc.createElement('canvas');
  handCanvas.width = 160;
  handCanvas.height = 160;
  handCanvas.setAttribute('aria-hidden', 'true');
  const hctx = handCanvas.getContext('2d') as unknown as HandDraw2D | null;
  if (hctx) drawHand(hctx, 60, 30, 1, (style?.getPropertyValue('--bones-bone') ?? '').trim() || DEFAULT_LOOK_COLORS.bone, true);
  handBox.append(handCanvas);
  feedback.append(figure(doc, handBox, 'The translucent bone hand that moves each counter in a demonstration, on the board itself.'));

  // Counter board (screens-look): the Look bar board at rest, with counters at the beam, and with a mistake column. No camera, no App names.
  const boards = add('Counter board');
  const col = (upper: 0 | 1, lower: 0 | 1 | 2 | 3 | 4, label: string, value: number) => ({ upper, lower, value, label });
  const sampleBoard = (cols: ReturnType<typeof col>[]): BoardState => ({ columns: cols, inUse: cols.length, selected: null, highlight: null });
  const boardSamples: readonly (readonly [string, BoardState, number | null])[] = [
    ['At rest: every counter dimmer and away from the beam.', sampleBoard([col(0, 0, '1s', 0), col(0, 0, '10s', 0), col(0, 0, '100s', 0)]), null],
    ['Counters at the beam are bright and glow, with a clear gap to the beam.', sampleBoard([col(1, 3, '1s', 8), col(0, 2, '10s', 20), col(0, 1, '100s', 100)]), null],
    ['A mistake: the column gets an outline and the words "Check here".', sampleBoard([col(0, 4, '1s', 4), col(1, 0, '10s', 50), col(0, 0, '100s', 0)]), 1],
  ];
  for (const [caption, board, mistakeColumn] of boardSamples) {
    const view = renderBoard(doc, { look: true });
    const box = h(doc, 'div', 'bones-sg-board-box');
    box.style.width = '640px';
    box.style.maxWidth = '100%';
    box.style.height = '450px';
    box.append(view.element);
    view.update({ board, mode: 'visible', liveText: caption, mistakeColumn });
    view.resize(640, 420, doc.defaultView?.devicePixelRatio ?? 1);
    boards.append(figure(doc, box, caption));
  }

  // Lean screen: the pure layout of two viewports as diagrams, and the real frame with the tray closed and open.
  const lean = add('Lean screen');
  const liveFrames: LeanFrame[] = [];
  for (const [vw, vh] of [[1280, 720], [390, 844]] as const) lean.append(layoutDiagram(doc, vw, vh));
  for (const open of [false, true]) {
    const box = h(doc, 'div', 'bones-sg-box-frame bones-sg-lean-live');
    const f = leanFrame(doc, { view: 'styleguide' });
    liveFrames.push(f);
    f.bar.append(topBar(doc, { appName: SAMPLE.title, controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: noop }] }).element);
    f.work.append(h(doc, 'p', 'bones-sg-placeholder', 'The board or the road goes here, the biggest thing on the screen.'));
    f.teacher.append(bonesSvg(doc, { expression: 'happy', size: 72, reducedMotion: reduced }));
    const sample = speechBubble(doc, { character: bonesSvg(doc, { expression: 'happy', size: 48, reducedMotion: reduced }), coachName: 'Bones' });
    sample.setText(SAMPLE.prompt);
    sample.setLive('off');
    f.bubble.append(sample.element);
    f.setPrimary(button(doc, { label: 'Start', variant: 'primary', onClick: noop }));
    f.tray.add('sample', button(doc, { label: 'Undo', variant: 'secondary', onClick: noop }));
    f.tray.add('sample-off', button(doc, { label: 'Redo', variant: 'secondary' }), 'Nothing to redo yet.');
    if (open) f.tray.open();
    // A page has one main landmark (the styleguide's own), so the sample's work slot becomes a plain box of the same look.
    const plainWork = h(doc, 'div', f.work.className);
    plainWork.append(...f.work.childNodes);
    f.work.replaceWith(plainWork);
    box.append(figure(doc, f.root, open ? 'The lean screen with the Tools tray open (an overlay: the work does not move).' : 'The lean screen with the Tools tray closed.'));
    lean.append(box);
  }

  // Corner camera: the slot with a placeholder picture and no camera.
  const corner = h(doc, 'div', 'bones-sg-box-frame bones-sg-corner-box');
  const slot = h(doc, 'div', 'bones-lean-camera');
  const picture = h(doc, 'div', 'bones-sg-camera-picture');
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', 'Placeholder for the small camera picture, mirrored, with your skeleton drawn over it');
  picture.append(iconSvg(doc, 'camera'));
  slot.append(picture);
  corner.append(h(doc, 'p', 'bones-sg-placeholder', 'The work is here. The camera picture is the small window in the corner, and only while Air mode is on.'), slot);
  add('Corner camera').append(corner);

  // Ghosts: the layer in a bordered box, once following the device's motion setting and once always still.
  const ghostLayers: Array<{ destroy(): void }> = [];
  const frames: FrameHost = view?.requestAnimationFrame ? { requestAnimationFrame: (cb) => view.requestAnimationFrame(cb), cancelAnimationFrame: (id) => view.cancelAnimationFrame(id) } : { requestAnimationFrame: () => 0, cancelAnimationFrame: () => undefined };
  const ghosts = add('Ghosts');
  for (const [label, still] of [['Motion on (still if your device asks for less motion)', false], ['Motion off', true]] as const) {
    const box = h(doc, 'div', 'bones-sg-box-frame bones-sg-ghost-box');
    const store = createMotionStore({ reduced: still || reduced });
    const layer = ambientLayer(doc, frames, store, 3);
    layer.setBounds({ x: 0, y: 0, w: GHOST_BOX.w, h: GHOST_BOX.h });
    layer.setKeepOut([GHOST_BOX.work]);
    const work = h(doc, 'p', 'bones-sg-placeholder bones-sg-ghost-work', 'The work: ghosts never cover it.');
    box.append(layer.element, work);
    ghosts.append(figure(doc, box, label));
    ghostLayers.push({
      destroy() {
        layer.destroy();
      },
    });
  }

  root.append(s.root);
  title.focus();
  return {
    element: s.root,
    destroy() {
      for (const l of ghostLayers) l.destroy();
      for (const f of liveFrames) {
        f.tray.close();
        f.destroy();
      }
      paused.destroy();
      banner.destroy();
      s.root.remove();
    },
  };
}

// The rib board: Bones's ribcage and the eight bars across his chest, as one inline SVG. Output only: it draws what it is told and reports a tap or a key on a bar
// to its owner. Colours come from `theme.css` (`--rib-1` to `--rib-8`) and the Skeleton's tokens; nothing here is a hard-coded colour.
import { svgEl } from '../../../skeleton/index';
import type { Rect } from '../../../skeleton/index';
import { BAR_COUNT, GUIDE_RING_PX, MARK_LABEL } from '../constants';
import { barGeometry } from './layout';

export interface BoardHandlers {
  /** The learner tapped or clicked a bar, or pressed Enter or Space on a focused bar. */
  play(bar: number): void;
}

/** What the board shows besides the bars' light: the Guide, the named bar, and the celebration. */
export interface BoardMarks {
  readonly guide: number | null;
  readonly mark: number | null;
  readonly celebrate: boolean;
}

export interface Board {
  readonly element: SVGSVGElement;
  /** Places the bars for a work area of `w` by `h` px. */
  resize(w: number, h: number): void;
  /** Which bars are lit. */
  setLit(lit: ReadonlySet<number>): void;
  setMarks(marks: BoardMarks): void;
  /** Shakes one bar once (the caller decides whether motion is allowed, and takes the class away later with `unshake`). */
  shake(bar: number): void;
  unshake(bar: number): void;
  destroy(): void;
}

/** Shows or hides a part by its `display` attribute, so the state is in the DOM and not only in the stylesheet. */
const show = (el: Element, on: boolean): void => el.setAttribute('display', on ? 'inline' : 'none');

const NS_LABEL = (n: number): string => `Bar ${n}`;

/** Draws the board into a new SVG element. */
export function createBoard(doc: Document, handlers: BoardHandlers): Board {
  const svg = svgEl(doc, 'svg', { class: 'rib-board', role: 'group', 'aria-label': "Bones's rib bars", focusable: 'false' });
  const chest = svgEl(doc, 'g', { class: 'rib-chest', 'aria-hidden': 'true' });
  const spine = svgEl(doc, 'rect', { class: 'rib-bone rib-spine', rx: '8' });
  const collar = svgEl(doc, 'path', { class: 'rib-bone rib-collar', fill: 'none' });
  const cage = svgEl(doc, 'path', { class: 'rib-bone rib-cage', fill: 'none' });
  chest.append(cage, spine, collar);
  const barsLayer = svgEl(doc, 'g', { class: 'rib-bars' });
  const check = svgEl(doc, 'g', { class: 'rib-check', 'aria-hidden': 'true' });
  check.append(svgEl(doc, 'circle', { class: 'rib-check-disc', r: '18' }), svgEl(doc, 'path', { class: 'rib-check-mark', d: 'M -9 1 L -2 8 L 10 -8', fill: 'none' }));
  show(check, false);
  svg.append(chest, barsLayer, check);

  interface BarParts {
    readonly g: SVGGElement;
    readonly fill: SVGRectElement;
    readonly num: SVGTextElement;
    readonly ring: SVGRectElement;
    readonly dot: SVGCircleElement;
    readonly outline: SVGRectElement;
    readonly label: SVGGElement;
    readonly labelRect: SVGRectElement;
    readonly labelText: SVGTextElement;
  }
  const parts: BarParts[] = [];
  const listeners: (() => void)[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const n = i + 1;
    const g = svgEl(doc, 'g', { class: 'rib-bar', 'data-bar': String(n), role: 'button', tabindex: '0', 'aria-label': NS_LABEL(n) });
    g.style.setProperty('--rib', `var(--rib-${n})`);
    g.style.setProperty('--i', String(i));
    const fill = svgEl(doc, 'rect', { class: 'rib-fill', rx: '12' });
    const ring = svgEl(doc, 'rect', { class: 'rib-guide-ring', rx: '16', fill: 'none', 'stroke-width': String(GUIDE_RING_PX) });
    const dot = svgEl(doc, 'circle', { class: 'rib-guide-dot', r: '6' });
    const outline = svgEl(doc, 'rect', { class: 'rib-mark-outline', rx: '14', fill: 'none' });
    const num = svgEl(doc, 'text', { class: 'rib-number', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    num.textContent = String(n);
    const label = svgEl(doc, 'g', { class: 'rib-mark-label' });
    const labelRect = svgEl(doc, 'rect', { rx: '12' });
    const labelText = svgEl(doc, 'text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    label.append(labelRect, labelText);
    for (const el of [ring, dot, outline, label]) show(el, false);
    g.append(fill, ring, dot, outline, num, label);
    barsLayer.append(g);
    parts.push({ g, fill, num, ring, dot, outline, label, labelRect, labelText });
    const onClick = (): void => handlers.play(n);
    const onKey = (e: Event): void => {
      const k = (e as KeyboardEvent).key;
      if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
        e.preventDefault(); // Space must not scroll the page
        handlers.play(n);
      }
    };
    g.addEventListener('click', onClick);
    g.addEventListener('keydown', onKey);
    listeners.push(() => {
      g.removeEventListener('click', onClick);
      g.removeEventListener('keydown', onKey);
    });
  }

  const setRect = (el: SVGElement, r: Rect, grow = 0): void => {
    el.setAttribute('x', String(r.x - grow));
    el.setAttribute('y', String(r.y - grow));
    el.setAttribute('width', String(r.w + 2 * grow));
    el.setAttribute('height', String(r.h + 2 * grow));
  };

  return {
    element: svg,
    resize(w, h) {
      const W = Math.max(1, Math.round(w));
      const H = Math.max(1, Math.round(h));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', String(W));
      svg.setAttribute('height', String(H));
      // Bones's chest: a rounded cage under the bars, a spine down the middle and a collar bone across the top.
      cage.setAttribute('d', `M ${W * 0.1} ${H * 0.08} C ${W * 0.01} ${H * 0.35}, ${W * 0.03} ${H * 0.85}, ${W * 0.2} ${H * 0.97} L ${W * 0.8} ${H * 0.97} C ${W * 0.97} ${H * 0.85}, ${W * 0.99} ${H * 0.35}, ${W * 0.9} ${H * 0.08}`);
      collar.setAttribute('d', `M ${W * 0.12} ${H * 0.07} Q ${W / 2} ${-H * 0.02} ${W * 0.88} ${H * 0.07}`);
      setRect(spine, { x: W / 2 - 7, y: H * 0.03, w: 14, h: H * 0.94 });
      // At the foot of the spine: the top of the chest is under Bones's head, which would hide it.
      check.setAttribute('transform', `translate(${W / 2} ${Math.max(22, H - 20)})`);
      const geo = barGeometry(W, H);
      geo.forEach((r, i) => {
        const p = parts[i] as BarParts;
        setRect(p.fill, r);
        setRect(p.ring, r, GUIDE_RING_PX + 3);
        setRect(p.outline, r, 6);
        p.dot.setAttribute('cx', String(r.x + r.w / 2));
        p.dot.setAttribute('cy', String(r.y + 14));
        p.num.setAttribute('x', String(r.x + r.w / 2));
        p.num.setAttribute('y', String(r.y + r.h / 2));
        p.num.style.fontSize = `${Math.max(18, Math.min(32, Math.round(r.w * 0.42)))}px`;
        const lw = 92;
        const lh = 30;
        const lx = Math.min(Math.max(r.x + r.w / 2 - lw / 2, 0), W - lw);
        const ly = r.y + r.h + 10 + lh <= H ? r.y + r.h + 10 : Math.max(0, r.y - lh - 10);
        p.labelRect.setAttribute('x', String(lx));
        p.labelRect.setAttribute('y', String(ly));
        p.labelRect.setAttribute('width', String(lw));
        p.labelRect.setAttribute('height', String(lh));
        p.labelText.setAttribute('x', String(lx + lw / 2));
        p.labelText.setAttribute('y', String(ly + lh / 2));
      });
    },
    setLit(lit) {
      parts.forEach((p, i) => p.g.classList.toggle('rib-lit', lit.has(i + 1)));
    },
    setMarks({ guide, mark, celebrate }) {
      svg.classList.toggle('rib-celebrate', celebrate);
      show(check, celebrate);
      parts.forEach((p, i) => {
        const n = i + 1;
        const guided = guide === n;
        const marked = mark === n;
        p.g.classList.toggle('rib-guided', guided);
        p.g.classList.toggle('rib-marked', marked);
        show(p.ring, guided);
        show(p.dot, guided);
        show(p.outline, marked);
        show(p.label, marked);
        // The words of the label are in the DOM only while a bar is named, so a screen at rest shows only the bar numbers.
        p.labelText.textContent = marked ? MARK_LABEL.replace('{n}', String(n)) : '';
        p.g.setAttribute('aria-label', marked ? `${NS_LABEL(n)}, try this one` : guided ? `${NS_LABEL(n)}, play this next` : NS_LABEL(n));
      });
    },
    shake(bar) {
      parts[bar - 1]?.g.classList.add('rib-shake');
    },
    unshake(bar) {
      parts[bar - 1]?.g.classList.remove('rib-shake');
    },
    destroy() {
      listeners.forEach((off) => off());
      svg.remove();
    },
  };
}

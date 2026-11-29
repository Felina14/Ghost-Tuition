// The on-screen pad: large buttons laid out row by row, each acting as one declared key (manifest `pad`). A finger or the mouse holds a button down while it
// touches it, several at once; Space, Enter or an assistive technology toggles a button down or up, so a learner who cannot hold several keys can still build a
// press-together. Down and up are sent as key inputs, so the App needs no pointer code. The state is shown by a filled shape, a check mark and text, never colour
// alone. Generic: it names no App and no key set.
import { PAD_MIN_HIT_PX } from '../constants';
import type { PadSpec } from '../types/lesson';
import { h } from '../ui/dom';
import { iconSvg } from '../ui/icons';
import { EMPTY_PAD, padDown, padKeysDown, reducePad, type PadDelivery, type PadInput, type PadState } from './model';

/** The text of the control that shows the pad on a wide screen, from the pad's title. */
export const showPadLabel = (title: string): string => `Show ${title.toLowerCase()}`;
export const hidePadLabel = (title: string): string => `Hide ${title.toLowerCase()}`;
/** What the status line says while the lesson is paused, so the pad's state is told in words. */
export const PAD_PAUSED_TEXT = 'Paused. The buttons wait until the lesson goes on.';

/** Whether the screen is narrow (below 900px), and when that changes. */
export interface PadViewport {
  isNarrow(): boolean;
  subscribe(listener: () => void): () => void;
}

export interface PadOptions {
  readonly spec: PadSpec;
  /** Receives the key inputs, without a time. */
  readonly send: (delivery: PadDelivery) => void;
  /** True while the lesson runs. A paused pad lets go of everything and ignores input. */
  readonly initialActive: boolean;
  readonly viewport: PadViewport;
}

export interface PadControl {
  readonly element: HTMLElement;
  setActive(active: boolean): void;
  /** The keys that are down, in the order of the buttons. */
  down(): readonly string[];
  /** Whether the buttons are shown: always below 900px, and on a wide screen only when the learner turned them on. */
  isOpen(): boolean;
  destroy(): void;
}

let padCounter = 0;

export function renderPad(doc: Document, root: HTMLElement, opts: PadOptions): PadControl {
  const { spec } = opts;
  const keys = spec.buttons.map((b) => b.key);
  const id = `bones-pad-${++padCounter}`;
  let state: PadState = EMPTY_PAD;
  let active = opts.initialActive;
  let wantOpen = false; // the learner's choice on a wide screen

  const wrap = h(doc, 'section', 'bones-pad');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', spec.title);
  wrap.style.setProperty('--bones-pad-columns', String(spec.columns));
  wrap.style.setProperty('--bones-pad-hit', `${PAD_MIN_HIT_PX}px`);
  const head = h(doc, 'div', 'bones-pad-head');
  head.append(h(doc, 'p', 'bones-pad-title', spec.title));
  const toggle = h(doc, 'button', 'bones-btn bones-btn--secondary bones-pad-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', `${id}-grid`);
  head.append(toggle);
  const grid = h(doc, 'div', 'bones-pad-grid');
  grid.id = `${id}-grid`;
  const status = h(doc, 'p', 'bones-pad-status');
  status.setAttribute('role', 'status');
  wrap.append(head, grid, status);

  const views = spec.buttons.map((b) => {
    const el = h(doc, 'button', 'bones-pad-button');
    el.type = 'button';
    el.setAttribute('aria-label', b.name);
    el.dataset['key'] = b.key;
    const label = h(doc, 'span', 'bones-pad-label', b.label);
    const check = iconSvg(doc, 'check');
    check.classList.add('bones-pad-check');
    const word = h(doc, 'span', 'bones-pad-word');
    const stateLine = h(doc, 'span', 'bones-pad-state');
    stateLine.append(check, word);
    el.append(label, stateLine);
    grid.append(el);
    return { key: b.key, el, check, word };
  });

  const isOpen = (): boolean => opts.viewport.isNarrow() || wantOpen;
  const render = (): void => {
    for (const v of views) {
      const down = padDown(state, v.key);
      v.el.setAttribute('aria-pressed', String(down));
      v.el.setAttribute('aria-disabled', String(!active));
      v.el.dataset['down'] = String(down);
      v.check.toggleAttribute('hidden', !down);
      v.word.textContent = down ? 'down' : 'up';
    }
    const open = isOpen();
    wrap.dataset['open'] = String(open);
    grid.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? hidePadLabel(spec.title) : showPadLabel(spec.title);
    status.textContent = active ? '' : PAD_PAUSED_TEXT;
  };
  const apply = (input: PadInput): void => {
    const out = reducePad(state, input, keys);
    state = out.state;
    for (const d of out.deliver) opts.send(d);
    render();
  };

  for (const v of views) {
    const on = (type: string, fn: (e: Event) => void): void => v.el.addEventListener(type, fn);
    on('pointerdown', (e) => {
      const p = e as PointerEvent;
      if (!active || (p.pointerType === 'mouse' && p.button !== 0)) return;
      try {
        v.el.setPointerCapture?.(p.pointerId);
      } catch {
        // A pointer that already ended cannot be captured; the press still counts and the up or cancel lets go.
      }
      apply({ kind: 'press', key: v.key, pointer: p.pointerId });
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(type, (e) => apply({ kind: 'release', key: v.key, pointer: (e as PointerEvent).pointerId }));
    on('contextmenu', (e) => e.preventDefault()); // a long press on a phone is a hold, not a menu
    // Space and Enter (and a screen reader's activate) arrive as a click with no pointer, `detail` 0: they toggle. A click that follows a pointer press
    // has a click count and is ignored, since the pointer events already did the work.
    on('click', (e) => {
      if ((e as MouseEvent).detail !== 0) return;
      if (active) apply({ kind: 'toggle', key: v.key });
    });
    // Holding Enter or Space must not toggle again and again.
    on('keydown', (e) => {
      const k = e as KeyboardEvent;
      if (k.repeat && (k.key === 'Enter' || k.key === ' ')) k.preventDefault();
    });
  }
  toggle.addEventListener('click', () => {
    wantOpen = !isOpen();
    if (!isOpen()) apply({ kind: 'reset' }); // hiding the buttons lets go of them, so nothing stays down out of sight
    else render();
  });
  const off = opts.viewport.subscribe(() => {
    if (!isOpen()) apply({ kind: 'reset' });
    else render();
  });
  root.append(wrap);
  render();

  return {
    element: wrap,
    setActive(next) {
      if (next === active) return;
      active = next;
      if (!active) apply({ kind: 'reset' });
      else render();
    },
    down: () => padKeysDown(state, keys),
    isOpen,
    destroy() {
      off();
      wrap.remove();
    },
  };
}

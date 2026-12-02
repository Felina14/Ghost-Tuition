import { HOME_DOOR_OPEN_DEG, HOME_LANTERN_PX } from '../constants';
import { diagnostic } from '../diagnostic';
import type { Rect } from '../stage/rect';
import type { DoorPreview, DoorPreviewFactory } from '../types/doorPreview';
import { svgEl } from '../ui/dom';
import type { MotionGate } from './motionGate';
import type { WalkIn } from './doorWalkIn';

/** Keys the door never forwards to its preview: Enter walks in, Tab moves on, Escape returns to the door. */
const OWN_KEYS = new Set(['Enter', 'Tab', 'Escape']);
/** How many planks a door leaf has. Five reads as a plank door at the door's size. */
const PLANKS = 5;

export interface DoorSpec {
  readonly id: string;
  readonly title: string;
  /** The link target, `#/<route>`. */
  readonly href: string;
  /** The picture shown in the doorway when the App has no live preview, or its preview fails. */
  readonly art: Element;
  /** The App's live preview, from its registration. */
  readonly preview?: DoorPreviewFactory | undefined;
  /** The learner walked in (a click on the frame, or Enter on the link). The Shell opens the App here. */
  readonly onEnter: () => void;
  /** The door has just opened (the creak is asked for here). */
  readonly onOpen?: (() => void) | undefined;
}

export interface DoorDeps {
  readonly doc: Document;
  readonly gate: Pick<MotionGate, 'allowed' | 'subscribe'>;
  readonly walk: Pick<WalkIn, 'walkIn'>;
}

export interface Door {
  /** The list item that holds everything: the lantern, the link with its frame, leaf and doorway. Place it with `left`, `top`, `width`, `height`. */
  readonly item: HTMLLIElement;
  /** The one link. Its accessible name is the App's title. */
  readonly link: HTMLAnchorElement;
  /** The doorway the preview draws in. */
  readonly opening: HTMLElement;
  isOpen(): boolean;
  /** Opens or closes by hand (a test, or a touch tap). */
  setOpen(open: boolean): void;
  destroy(): void;
}

/** Pure. The door's rectangle with its lantern above it, on a wide screen; on a narrow one the lantern sits inside the frame, so it is the door itself. */
export function doorGroupRect(door: Rect, wide: boolean): Rect {
  if (!wide) return door;
  const top = Math.max(0, door.y - HOME_LANTERN_PX);
  return { x: door.x, y: top, w: door.w, h: door.y + door.h - top };
}

/** A hanging lantern: chain, cap, glass lit from inside, base. Original SVG, token colours only. Decorative. */
function lanternSvg(doc: Document): SVGSVGElement {
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 56 100', class: 'bones-door-lantern-art', 'aria-hidden': 'true', focusable: 'false' });
  const iron = 'fill: color-mix(in srgb, var(--bones-border) 60%, var(--bones-bg))';
  const chain = svgEl(doc, 'path', { d: 'M28 0 L28 26', 'stroke-width': '3', 'stroke-dasharray': '5 3' });
  chain.setAttribute('style', 'stroke: var(--bones-border-control); fill: none');
  const cap = svgEl(doc, 'path', { d: 'M12 44 L28 26 L44 44 Z' });
  cap.setAttribute('style', iron);
  const glass = svgEl(doc, 'rect', { x: '14', y: '44', width: '28', height: '34', rx: '5', class: 'bones-door-lantern-glass' });
  glass.setAttribute('style', 'fill: var(--bones-flame)');
  const bars = svgEl(doc, 'path', { d: 'M28 44 L28 78 M14 61 L42 61', 'stroke-width': '2.5', fill: 'none' });
  bars.setAttribute('style', 'stroke: color-mix(in srgb, var(--bones-border) 60%, var(--bones-bg))');
  const base = svgEl(doc, 'rect', { x: '10', y: '78', width: '36', height: '8', rx: '3' });
  base.setAttribute('style', iron);
  svg.append(chain, cap, glass, bars, base);
  return svg;
}

function span(doc: Document, cls: string): HTMLElement {
  const e = doc.createElement('span');
  e.className = cls;
  return e;
}

/**
 * One Hub door (home-alive Req 5): a link inside an arched frame, with a wooden plank leaf on iron hinges and a lantern above. On hover or focus
 * the leaf opens to `HOME_DOOR_OPEN_DEG` and warm light spills; the App's live preview runs in the doorway while the door is open. A click on the
 * frame or Enter on the link walks in; keys and taps inside the doorway never do. The door knows no App: title, art and preview come from the caller.
 */
export function createDoor(deps: DoorDeps, spec: DoorSpec): Door {
  const { doc, gate } = deps;
  const item = doc.createElement('li');
  item.className = 'bones-hub-door-item';
  const lantern = span(doc, 'bones-door-lantern');
  lantern.setAttribute('aria-hidden', 'true');
  lantern.dataset['lit'] = 'true';
  lantern.append(lanternSvg(doc));

  const link = doc.createElement('a');
  link.className = 'bones-door';
  link.href = spec.href;
  link.dataset['app'] = spec.id;
  link.style.setProperty('--door-angle', '0deg');

  const inside = span(doc, 'bones-door-inside');
  const opening = span(doc, 'bones-door-pic');
  // The preview is a picture to play with, not part of the link's name.
  opening.setAttribute('aria-hidden', 'true');
  opening.append(spec.art);
  const light = span(doc, 'bones-door-light');
  const leaf = span(doc, 'bones-door-leaf');
  leaf.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < PLANKS; i += 1) leaf.append(span(doc, `bones-door-plank bones-door-plank--${i + 1}`));
  for (const where of ['top', 'bottom']) leaf.append(span(doc, `bones-door-hinge bones-door-hinge--${where}`));
  leaf.append(span(doc, 'bones-door-knob'));
  inside.append(opening, light, leaf);
  link.append(inside, span(doc, 'bones-door-title bones-door-plaque'));
  (link.querySelector('.bones-door-title') as HTMLElement).textContent = spec.title;
  item.append(lantern, link);

  // ---- The live preview: made the first time the door opens, started on each open, stopped on each close. ----
  let preview: DoorPreview | null = null;
  let failed = false;
  const fail = (what: string, e: unknown): void => {
    failed = true;
    diagnostic('door-preview', spec.id, `${what}: ${e instanceof Error ? e.message : String(e)}`);
    try {
      preview?.dispose();
    } catch {
      // A preview that cannot even be disposed is simply dropped.
    }
    preview = null;
    opening.replaceChildren(spec.art);
  };
  const ensurePreview = (): void => {
    if (preview !== null || failed || !spec.preview) return;
    try {
      opening.replaceChildren();
      preview = spec.preview({ element: opening, motionAllowed: () => gate.allowed() });
    } catch (e) {
      fail('could not be made', e);
    }
  };

  // ---- Open and closed: hover, focus or a touch tap keeps it open. ----
  let hover = false;
  let focused = false;
  let touched = false;
  let open = false;
  let lastPointer = '';
  const apply = (): void => {
    const want = hover || focused || touched;
    if (want === open) return;
    open = want;
    link.dataset['open'] = String(open);
    link.style.setProperty('--door-angle', `${open ? HOME_DOOR_OPEN_DEG : 0}deg`);
    if (open) {
      spec.onOpen?.();
      ensurePreview();
      try {
        preview?.start();
      } catch (e) {
        fail('could not start', e);
      }
    } else {
      try {
        preview?.stop();
      } catch (e) {
        fail('could not stop', e);
      }
    }
  };
  link.dataset['open'] = 'false';

  const onEnter = (e: PointerEvent): void => {
    // A finger has no hover: it opens the door with a tap instead (below).
    if (e.pointerType === 'touch') return;
    hover = true;
    apply();
  };
  const onLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    hover = false;
    apply();
  };
  const onFocusIn = (): void => {
    focused = true;
    apply();
  };
  const onFocusOut = (e: FocusEvent): void => {
    if (e.relatedTarget instanceof Node && item.contains(e.relatedTarget)) return;
    focused = false;
    apply();
  };
  const onPointerDown = (e: PointerEvent): void => {
    lastPointer = e.pointerType;
  };
  const onClick = (e: MouseEvent): void => {
    // The Shell opens the App, so the page is never reloaded.
    e.preventDefault();
    // Taps and clicks in the doorway play the preview; they never walk in (Req 5.9).
    if (open && e.target instanceof Node && opening.contains(e.target)) return;
    // A finger's first tap opens the door; the second walks in.
    if (lastPointer === 'touch' && !open) {
      touched = true;
      apply();
      return;
    }
    deps.walk.walkIn(link, spec.onEnter);
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!open) return;
    if (e.key === 'Escape') {
      // Back to the door link, and a touch-opened door shuts.
      touched = false;
      link.focus();
      apply();
      return;
    }
    if (OWN_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    // A key typed on the link (or anywhere in the door outside the doorway) goes to the preview as if it had been typed there.
    if (e.target instanceof Node && opening.contains(e.target)) return;
    const copy = new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, bubbles: true, cancelable: true });
    opening.dispatchEvent(copy);
    if (copy.defaultPrevented) e.preventDefault();
  };
  // A tap away from a touch-opened door shuts it.
  const onOutside = (e: PointerEvent): void => {
    if (touched && e.target instanceof Node && !item.contains(e.target)) {
      touched = false;
      apply();
    }
  };

  item.addEventListener('pointerenter', onEnter);
  item.addEventListener('pointerleave', onLeave);
  item.addEventListener('focusin', onFocusIn);
  item.addEventListener('focusout', onFocusOut);
  item.addEventListener('pointerdown', onPointerDown, true);
  link.addEventListener('click', onClick);
  item.addEventListener('keydown', onKeyDown);
  doc.addEventListener('pointerdown', onOutside);

  return {
    item,
    link,
    opening,
    isOpen: () => open,
    setOpen(v) {
      hover = v;
      focused = false;
      touched = false;
      apply();
    },
    destroy() {
      doc.removeEventListener('pointerdown', onOutside);
      hover = focused = touched = false;
      apply();
      try {
        preview?.dispose();
      } catch {
        // Dropped with the door.
      }
      preview = null;
    },
  };
}

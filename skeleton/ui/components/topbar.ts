import { h } from '../dom';
import { iconSvg, logoSvg, type UiIconId } from '../icons';
import { button } from './button';

/** The product's name. Not a coach name and not an App name. */
export const PRODUCT_NAME = 'Ghost Tuition';

export type BarControlId = 'voice' | 'sound' | 'captions' | 'info' | 'pause' | 'motion' | 'ambience' | 'tools' | 'back';

export interface BarControl {
  readonly id: BarControlId;
  /** The visible label, also the accessible name. */
  readonly label: string;
  readonly icon: UiIconId;
  /** For a toggle: the icon shown while it is NOT pressed. When absent the icon never changes (pause and back). */
  readonly offIcon?: UiIconId;
  /** Present for a toggle. */
  readonly pressed?: boolean;
  /** One sentence that says why the control behaves as it does (for example why motion cannot be turned on). Shown as the tooltip and read by screen readers after the name. */
  readonly hint?: string;
  readonly onClick: () => void;
}

export interface TopBarOptions {
  readonly appName: string;
  /** Rendered in this order, which is also the tab order. A control that does not apply is left out, never hidden. */
  readonly controls: readonly BarControl[];
}

export interface TopBar {
  readonly element: HTMLElement;
  control(id: BarControlId): HTMLButtonElement | undefined;
  /** Updates a toggle: `aria-pressed` and the icon change together, so state is never colour alone (Req 5.5). */
  setPressed(id: BarControlId, pressed: boolean): void;
  /**
   * Adds controls a screen owns (the lesson adds voice, captions and pause to the Shell's back control). Every control
   * goes to its place in the fixed order voice, sound, captions, info, pause, motion, ambience, tools, back, so DOM order stays the tab order. A control id
   * that is already present is replaced. Returns a function that removes what was added.
   */
  add(controls: readonly BarControl[]): () => void;
  /**
   * Icon-only controls (Look bar screens): each label becomes text for screen readers only, so the bar shows icons, and the label still names the
   * control, shows as its tooltip, and appears beside it on keyboard focus (look.css). Applies to controls added later too.
   */
  setIconOnly(on: boolean): void;
}

const ORDER: readonly BarControlId[] = ['voice', 'sound', 'captions', 'info', 'pause', 'motion', 'ambience', 'tools', 'back'];

/** The header: logo and app name on the left, small icon-and-label controls on the right (Req 5.5, 5.6). */
export function topBar(doc: Document, opts: TopBarOptions): TopBar {
  const element = h(doc, 'header', 'bones-topbar');
  const brand = h(doc, 'div', 'bones-brand');
  brand.append(logoSvg(doc));
  // The product name for screen readers, unless the visible name already is the product name.
  if (opts.appName !== PRODUCT_NAME) brand.append(h(doc, 'span', 'bones-sr-only', PRODUCT_NAME));
  brand.append(h(doc, 'span', 'bones-brand-name', opts.appName));
  const bar = h(doc, 'div', 'bones-bar-controls');
  const buttons = new Map<BarControlId, { readonly b: HTMLButtonElement; readonly spec: BarControl }>();
  let iconOnly = false;
  const applyIconOnly = (b: HTMLButtonElement): void => void b.querySelector('.bones-btn-label')?.classList.toggle('bones-sr-only', iconOnly);

  const swapIcon = (b: HTMLButtonElement, spec: BarControl, pressed: boolean): void => {
    const next = pressed || spec.offIcon === undefined ? spec.icon : spec.offIcon;
    b.querySelector('svg')?.replaceWith(iconSvg(doc, next));
  };

  const make = (spec: BarControl): HTMLButtonElement => {
    const b = button(doc, { label: spec.label, variant: 'icon', icon: pressedIcon(spec), ...(spec.pressed !== undefined ? { pressed: spec.pressed } : {}), onClick: () => spec.onClick() });
    b.classList.add('bones-bar-control');
    b.title = spec.hint ? `${spec.label}. ${spec.hint}` : spec.label;
    if (spec.hint) b.append(h(doc, 'span', 'bones-sr-only', spec.hint));
    b.dataset['control'] = spec.id;
    applyIconOnly(b);
    return b;
  };
  const place = (spec: BarControl): void => {
    buttons.get(spec.id)?.b.remove();
    const b = make(spec);
    buttons.set(spec.id, { b, spec });
    const after = ORDER.slice(ORDER.indexOf(spec.id) + 1).map((id) => buttons.get(id)?.b).find((x) => x !== undefined && x.parentElement === bar);
    bar.insertBefore(b, after ?? null);
  };
  // The given order is kept for the initial controls, as documented.
  for (const spec of opts.controls) {
    const b = make(spec);
    buttons.set(spec.id, { b, spec });
    bar.append(b);
  }
  element.append(brand, bar);

  return {
    element,
    control: (id) => buttons.get(id)?.b,
    add(controls) {
      for (const spec of controls) place(spec);
      const ids = controls.map((c) => c.id);
      return () => {
        for (const id of ids) {
          buttons.get(id)?.b.remove();
          buttons.delete(id);
        }
      };
    },
    setIconOnly(on) {
      iconOnly = on;
      element.classList.toggle('bones-topbar--icons', on);
      for (const { b } of buttons.values()) applyIconOnly(b);
    },
    setPressed(id, pressed) {
      const entry = buttons.get(id);
      if (!entry || entry.spec.pressed === undefined) return;
      entry.b.setAttribute('aria-pressed', String(pressed));
      swapIcon(entry.b, entry.spec, pressed);
    },
  };
}

function pressedIcon(spec: BarControl): UiIconId {
  return spec.pressed === false && spec.offIcon !== undefined ? spec.offIcon : spec.icon;
}

import { h } from '../dom';
import { iconSvg, logoSvg, type UiIconId } from '../icons';
import { button } from './button';

export type BarControlId = 'voice' | 'captions' | 'pause' | 'back';

export interface BarControl {
  readonly id: BarControlId;
  /** The visible label, also the accessible name. */
  readonly label: string;
  readonly icon: UiIconId;
  /** For a toggle: the icon shown while it is NOT pressed. When absent the icon never changes (pause and back). */
  readonly offIcon?: UiIconId;
  /** Present for a toggle. */
  readonly pressed?: boolean;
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
}

/** The header: logo and app name on the left, small icon-and-label controls on the right (Req 5.5, 5.6). */
export function topBar(doc: Document, opts: TopBarOptions): TopBar {
  const element = h(doc, 'header', 'bones-topbar');
  const brand = h(doc, 'div', 'bones-brand');
  brand.append(logoSvg(doc), h(doc, 'span', 'bones-sr-only', 'Bones'), h(doc, 'span', 'bones-brand-name', opts.appName));
  const bar = h(doc, 'div', 'bones-bar-controls');
  const buttons = new Map<BarControlId, { readonly b: HTMLButtonElement; readonly spec: BarControl }>();

  const swapIcon = (b: HTMLButtonElement, spec: BarControl, pressed: boolean): void => {
    const next = pressed || spec.offIcon === undefined ? spec.icon : spec.offIcon;
    b.querySelector('svg')?.replaceWith(iconSvg(doc, next));
  };

  for (const spec of opts.controls) {
    const b = button(doc, { label: spec.label, variant: 'icon', icon: pressedIcon(spec), ...(spec.pressed !== undefined ? { pressed: spec.pressed } : {}), onClick: () => spec.onClick() });
    b.classList.add('bones-bar-control');
    b.title = spec.label;
    b.dataset['control'] = spec.id;
    buttons.set(spec.id, { b, spec });
    bar.append(b);
  }
  element.append(brand, bar);

  return {
    element,
    control: (id) => buttons.get(id)?.b,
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

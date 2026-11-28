import { h } from '../dom';
import { iconSvg, type AnyIconId } from '../icons';

export type ButtonVariant = 'primary' | 'secondary' | 'icon';

export interface ButtonOptions {
  /** Visible text. May be empty for an icon button that has an `ariaLabel`. */
  readonly label?: string;
  readonly variant: ButtonVariant;
  readonly icon?: AnyIconId;
  /** Accessible name when the visible text is empty or too short to say what the control does. */
  readonly ariaLabel?: string;
  readonly onClick?: (event: MouseEvent) => void;
  readonly disabled?: boolean;
  /** Shown as text inside a disabled button, so the reason is not only implied (Req 4.7). */
  readonly disabledReason?: string;
  /** Makes it a toggle: sets `aria-pressed`. */
  readonly pressed?: boolean;
}

/**
 * A pill button (Req 4.1 to 4.3, 4.7, 4.8). It throws when it would have no accessible name, because a
 * nameless button is a bug in the caller, not a state a learner can recover from. A disabled button stays in the
 * page and keeps a 3:1 border (components.css). One primary button per screen: see `primaryButtons`.
 */
export function button(doc: Document, opts: ButtonOptions): HTMLButtonElement {
  const label = (opts.label ?? '').trim();
  const name = (opts.ariaLabel ?? '').trim();
  if (label === '' && name === '') throw new Error('button needs visible text or an aria-label');
  const b = h(doc, 'button', `bones-btn bones-btn--${opts.variant}`);
  b.type = 'button';
  if (opts.icon) b.append(iconSvg(doc, opts.icon));
  if (label !== '') b.append(h(doc, 'span', 'bones-btn-label', label));
  if (name !== '') b.setAttribute('aria-label', name);
  if (opts.pressed !== undefined) b.setAttribute('aria-pressed', String(opts.pressed));
  if (opts.disabled) {
    b.disabled = true;
    if (opts.disabledReason) b.append(h(doc, 'span', 'bones-btn-reason', opts.disabledReason));
  }
  if (opts.onClick) b.addEventListener('click', opts.onClick);
  return b;
}

/** Every primary button under `root`. A screen has at most one (Req 4.3). */
export function primaryButtons(root: ParentNode): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>('button.bones-btn--primary')];
}

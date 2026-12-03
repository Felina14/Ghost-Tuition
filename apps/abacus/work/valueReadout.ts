// The one large number above the board (screens-look, design "Value readout"). It shows a number it is given and judges nothing.
import { h } from '../../../skeleton/index';

export interface ValueReadout {
  readonly element: HTMLElement;
  /** Shows `value`, or an empty readout for null. Cheap; call it on every commit, not on every animation frame. */
  set(value: number | null): void;
  destroy(): void;
}

/** A large number in the display font. `role="status"` with `aria-live="off"`: the board already announces its own changes, so this never repeats them. */
export function valueReadout(doc: Document): ValueReadout {
  const element = h(doc, 'div', 'bones-value');
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'off');
  const number = h(doc, 'span', 'bones-value-number');
  number.setAttribute('aria-hidden', 'true');
  element.append(number);
  return {
    element,
    set(value) {
      number.textContent = value === null ? '' : String(value);
      element.setAttribute('aria-label', value === null ? 'No value' : `Board shows ${value}`);
    },
    destroy: () => element.remove(),
  };
}

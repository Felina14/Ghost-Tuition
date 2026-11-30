import { STATUS_CARD_MAX_HEIGHT_RATIO } from '../../constants';
import { h } from '../dom';

/**
 * A small status card for one short hint that has no body part to point at (a wrong column, a wrong zone). It sits in the status dock below the work area, never
 * over the camera picture or the board (camera-mirror-fix 2.13). `role="status"` and `aria-live="polite"` so it is announced without taking focus; it has no button
 * and no tab stop, takes no pointer, uses the body text size (16 px or more) and no danger colour, and its height is capped at STATUS_CARD_MAX_HEIGHT_RATIO of the
 * viewport (one or two lines normally take far less).
 */
export interface StatusCard {
  /** Always in the DOM, so that a change of its text is announced. */
  readonly element: HTMLElement;
  /** Shows the hint. The same words again are not set again, so a screen reader does not repeat them. */
  show(text: string): void;
  hide(): void;
  isShown(): boolean;
  destroy(): void;
}

export function statusCard(doc: Document): StatusCard {
  const element = h(doc, 'div', 'bones-status-card');
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  element.style.setProperty('--bones-status-card-max-ratio', String(STATUS_CARD_MAX_HEIGHT_RATIO));
  element.dataset['open'] = 'false';
  const text = h(doc, 'p', 'bones-status-card-text');
  text.hidden = true;
  element.append(text);
  let shown = false;
  return {
    element,
    show(next) {
      if (shown && text.textContent === next) return;
      text.textContent = next;
      text.hidden = false;
      shown = true;
      element.dataset['open'] = 'true';
    },
    hide() {
      if (!shown) return;
      shown = false;
      text.hidden = true;
      text.textContent = '';
      element.dataset['open'] = 'false';
    },
    isShown: () => shown,
    destroy() {
      shown = false;
      element.remove();
    },
  };
}

import { PAUSE_BANNER_MAX_HEIGHT_RATIO } from '../../constants';
import { ghostSvg } from '../characters/ghost';
import { h } from '../dom';

/** What follows the lost parts in the line of a tracking-loss pause. A pause is never a mistake. */
export const TRACKING_REASSURANCE = 'Nothing counts while I cannot see you.';

/** What the banner says. Calm words: a pause is never a mistake (Req 15.5). */
export const PAUSE_BANNER_COPY = {
  title: "I can't see you",
  reason: 'Come back into view and we will carry on by ourselves. Nothing counts while I cannot see you.',
} as const;

export interface PauseBannerOptions {
  readonly reducedMotion: () => boolean;
}

export interface PauseBanner {
  /** Always in the DOM, so that a change of its text is announced. Put it inside the box it sits on (the camera and skeleton stack). */
  readonly element: HTMLElement;
  /**
   * Shows the banner. `detail` says what the camera lost ("I lost your right hand. Hold it up in front of the camera."); it is followed by the calm line that nothing
   * counts. `null` gives the standard reason.
   */
  show(detail: string | null): void;
  hide(): void;
  isShown(): boolean;
  destroy(): void;
}

/**
 * The tracking-loss notice: a compact, non-modal status at the bottom edge of the "You" panel. `role="status"` and `aria-live="polite"`, so it is announced without
 * taking focus; it has no button and no tab stop (a tracking pause ends by itself when the camera sees the learner again), and `pointer-events: none` in CSS, so it never
 * blocks the learner's own controls. It is not a dialog, uses no danger colour, and its Ghost is a still pose under Reduced_Motion.
 */
export function pauseBanner(doc: Document, opts: PauseBannerOptions): PauseBanner {
  const element = h(doc, 'div', 'bones-pause-banner');
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  element.style.setProperty('--bones-pause-banner-max-ratio', String(PAUSE_BANNER_MAX_HEIGHT_RATIO));
  element.dataset['open'] = 'false';
  const card = h(doc, 'div', 'bones-pause-banner-card');
  card.hidden = true;
  const peek = h(doc, 'span', 'bones-pause-banner-peek');
  peek.setAttribute('aria-hidden', 'true');
  const words = h(doc, 'span', 'bones-pause-banner-words');
  const title = h(doc, 'strong', 'bones-pause-banner-title');
  const reason = h(doc, 'span', 'bones-pause-banner-reason');
  words.append(title, reason);
  card.append(peek, words);
  element.append(card);
  let shown = false;
  let lastDetail: string | null | undefined;

  const paint = (detail: string | null): void => {
    title.textContent = PAUSE_BANNER_COPY.title;
    reason.textContent = detail !== null ? `${detail} ${TRACKING_REASSURANCE}` : PAUSE_BANNER_COPY.reason;
  };

  return {
    element,
    show(detail) {
      if (shown && detail === lastDetail) return; // the same words again are not set again, so a screen reader does not repeat them
      lastDetail = detail;
      if (!shown) peek.replaceChildren(ghostSvg(doc, { expression: 'thinking', size: 40, reducedMotion: opts.reducedMotion() }));
      paint(detail);
      shown = true;
      element.dataset['open'] = 'true';
      card.hidden = false;
    },
    hide() {
      if (!shown) return;
      shown = false;
      lastDetail = undefined;
      element.dataset['open'] = 'false';
      card.hidden = true;
      title.textContent = '';
      reason.textContent = '';
    },
    isShown: () => shown,
    destroy() {
      shown = false;
      element.remove();
    },
  };
}

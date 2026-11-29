import { ghostSvg } from '../characters/ghost';
import { h } from '../dom';
import { button } from './button';

export type PauseCause = 'manual' | 'tracking';

export interface PauseCopy {
  readonly title: string;
  readonly reason: string;
}

/** What the overlay says. Calm words: a pause is never a mistake (Req 15.5). */
export const PAUSE_COPY: Readonly<Record<PauseCause, PauseCopy>> = {
  manual: { title: 'Paused', reason: 'Take your time. Press Resume when you are ready to carry on.' },
  tracking: { title: "I can't see you", reason: 'Come back into view and we will carry on by ourselves. Nothing counts while I cannot see you.' },
};
/** What follows the lost parts in the reason of a tracking-loss pause. A pause is never a mistake. */
export const TRACKING_REASSURANCE = 'Nothing counts while I cannot see you.';
export const RESUME_LABEL = 'Resume';
/** Shown inside the Resume button while it cannot be used, so the reason is text (Req 4.7). */
export const RESUME_WAITING_REASON = 'Carries on when I can see you';

export interface PausedOverlayOptions {
  readonly onResume: () => void;
  readonly reducedMotion: () => boolean;
  /** `inline` builds the card only, with no backdrop, no modal flag and no focus trap (the styleguide sample, Req 19.6). */
  readonly inline?: boolean;
}

export interface PausedOverlay {
  readonly element: HTMLElement;
  /** Opens for a cause, or changes the cause of an open overlay. Records the focused element and moves focus in. */
  open(cause: PauseCause): void;
  /** Closes and puts focus back where it was. */
  close(): void;
  cause(): PauseCause | null;
  /**
   * What the camera lost, in the learner's words ("I lost your left hand. Hold it up in front of the camera."). While a tracking-loss pause is open it is the reason, with the
   * calm line that nothing counts; `null` brings back the standard reason. It does not move focus or change the cause.
   */
  setDetail(text: string | null): void;
  destroy(): void;
}

let counter = 0;

/**
 * The paused overlay (Req 15.1 to 15.6): a dimmed backdrop and a centred card with the Ghost peeking over the top
 * edge, a title, one sentence of reason and the primary Resume button. A `role="dialog"` with `aria-modal`, named by
 * its title and described by its reason. While it is open Tab and Shift+Tab stay inside the card, and Esc resumes a
 * manual pause. A tracking-loss pause cannot be dismissed: it closes when the caller sees tracking return. No danger
 * colour and no loop animation; the Ghost is a still pose under Reduced_Motion.
 */
export function pausedOverlay(doc: Document, opts: PausedOverlayOptions): PausedOverlay {
  const id = `bones-pause-${++counter}`;
  const backdrop = h(doc, 'div', opts.inline ? 'bones-overlay bones-overlay--inline' : 'bones-overlay');
  const card = h(doc, 'section', 'bones-overlay-card');
  if (!opts.inline) {
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
  }
  card.setAttribute('aria-labelledby', `${id}-title`);
  card.setAttribute('aria-describedby', `${id}-reason`);
  const peek = h(doc, 'div', 'bones-overlay-peek');
  peek.setAttribute('aria-hidden', 'true');
  const title = h(doc, 'h2', 'bones-overlay-title');
  title.id = `${id}-title`;
  title.tabIndex = -1;
  const reason = h(doc, 'p', 'bones-overlay-reason');
  reason.id = `${id}-reason`;
  const actions = h(doc, 'div', 'bones-overlay-actions');
  card.append(peek, title, reason, actions);
  backdrop.append(card);
  backdrop.hidden = !opts.inline;

  let current: PauseCause | null = null;
  let detail: string | null = null;
  let opener: Element | null = null;
  let resume: HTMLButtonElement | null = null;

  const paint = (cause: PauseCause): void => {
    const copy = PAUSE_COPY[cause];
    title.textContent = copy.title;
    reason.textContent = cause === 'tracking' && detail !== null ? `${detail} ${TRACKING_REASSURANCE}` : copy.reason;
    card.dataset['cause'] = cause;
    peek.replaceChildren(ghostSvg(doc, { expression: cause === 'manual' ? 'happy' : 'thinking', size: 88, reducedMotion: opts.reducedMotion() }));
    const waiting = cause === 'tracking';
    resume = button(doc, { label: RESUME_LABEL, variant: 'primary', icon: 'play', onClick: () => opts.onResume(), ...(waiting ? { disabled: true, disabledReason: RESUME_WAITING_REASON } : {}) });
    actions.replaceChildren(resume);
  };

  const focusables = (): HTMLElement[] => [...card.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  const focusIn = (): void => {
    const first = focusables()[0];
    (first ?? title).focus();
  };

  const onKey = (e: KeyboardEvent): void => {
    if (current === null) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (current === 'manual') opts.onResume();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (list.length === 0) {
      e.preventDefault();
      title.focus();
      return;
    }
    const first = list[0] as HTMLElement;
    const last = list[list.length - 1] as HTMLElement;
    const active = doc.activeElement;
    if (!card.contains(active)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && (active === first || active === title)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };
  // Focus that escapes the card (a click outside, a script) is brought back while the overlay is open.
  const onFocusIn = (e: FocusEvent): void => {
    if (current === null || card.contains(e.target as Node)) return;
    focusIn();
  };

  if (opts.inline) paint('manual');

  return {
    element: backdrop,
    open(cause) {
      if (opts.inline) {
        paint(cause);
        return;
      }
      const wasOpen = current !== null;
      current = cause;
      paint(cause);
      if (!wasOpen) {
        opener = doc.activeElement;
        backdrop.hidden = false;
        doc.addEventListener('keydown', onKey, true);
        doc.addEventListener('focusin', onFocusIn);
      }
      focusIn();
    },
    close() {
      if (current === null) return;
      current = null;
      backdrop.hidden = true;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('focusin', onFocusIn);
      const back = opener;
      opener = null;
      if (back && 'focus' in back && doc.contains(back)) (back as HTMLElement).focus();
    },
    cause: () => current,
    setDetail(text) {
      if (text === detail) return;
      detail = text;
      const shown = current ?? (opts.inline ? (card.dataset['cause'] as PauseCause | undefined) ?? null : null);
      if (shown === 'tracking') reason.textContent = detail !== null ? `${detail} ${TRACKING_REASSURANCE}` : PAUSE_COPY.tracking.reason;
    },
    destroy() {
      current = null;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('focusin', onFocusIn);
      backdrop.remove();
    },
  };
}

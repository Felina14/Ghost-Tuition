import { ghostSvg } from '../characters/ghost';
import { h } from '../dom';
import { button } from './button';

/** Only a pause the learner asked for opens this card. A tracking loss is a compact banner (`banner.ts`), not a dialog. */
export type PauseCause = 'manual';

export interface PauseCopy {
  readonly title: string;
  readonly reason: string;
}

/** What the overlay says. Calm words: a pause is never a mistake (Req 15.5). */
export const PAUSE_COPY: Readonly<Record<PauseCause, PauseCopy>> = {
  manual: { title: 'Paused', reason: 'Take your time. Press Resume when you are ready to carry on.' },
};
export const RESUME_LABEL = 'Resume';

export interface PausedOverlayOptions {
  readonly onResume: () => void;
  readonly reducedMotion: () => boolean;
  /** `inline` builds the card only, with no backdrop, no modal flag and no focus trap (the styleguide sample, Req 19.6). */
  readonly inline?: boolean;
  /**
   * `dock` builds the compact card that sits in the status dock below the work area (camera-mirror-fix 2.14): no backdrop, no modal flag and no focus
   * trap, because it covers nothing and the page behind it is not blocked. It is a labelled region, focus moves to Resume, Esc resumes, and focus returns
   * to the Pause control on close. The gate still stops all judging while it is open.
   */
  readonly dock?: boolean;
}

export interface PausedOverlay {
  readonly element: HTMLElement;
  /** Opens the card. Records the focused element and moves focus in. */
  open(cause?: PauseCause): void;
  /** Closes and puts focus back where it was. */
  close(): void;
  cause(): PauseCause | null;
  destroy(): void;
}

let counter = 0;

/**
 * The paused overlay (Req 15.1 to 15.6): a dimmed backdrop and a centred card with the Ghost peeking over the top
 * edge, a title, one sentence of reason and the primary Resume button. A `role="dialog"` with `aria-modal`, named by
 * its title and described by its reason. While it is open Tab and Shift+Tab stay inside the card, and Esc resumes. No danger colour
 * and no loop animation; the Ghost is a still pose under Reduced_Motion.
 */
export function pausedOverlay(doc: Document, opts: PausedOverlayOptions): PausedOverlay {
  const id = `bones-pause-${++counter}`;
  const backdrop = h(doc, 'div', opts.inline ? 'bones-overlay bones-overlay--inline' : opts.dock ? 'bones-overlay bones-overlay--dock' : 'bones-overlay');
  const card = h(doc, 'section', 'bones-overlay-card');
  if (opts.dock) {
    card.setAttribute('role', 'region'); // it blocks nothing, so it is a labelled region and not a modal dialog
  } else if (!opts.inline) {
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
  let opener: Element | null = null;
  let resume: HTMLButtonElement | null = null;

  const paint = (cause: PauseCause): void => {
    const copy = PAUSE_COPY[cause];
    title.textContent = copy.title;
    reason.textContent = copy.reason;
    card.dataset['cause'] = cause;
    peek.replaceChildren(ghostSvg(doc, { expression: 'happy', size: opts.dock ? 40 : 88, reducedMotion: opts.reducedMotion() }));
    resume = button(doc, { label: RESUME_LABEL, variant: 'primary', icon: 'play', onClick: () => opts.onResume() });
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
      opts.onResume();
      return;
    }
    if (e.key !== 'Tab' || opts.dock) return; // the dock card traps nothing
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
    if (opts.dock || current === null || card.contains(e.target as Node)) return;
    focusIn();
  };

  if (opts.inline) paint('manual');

  return {
    element: backdrop,
    open(cause = 'manual') {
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
    destroy() {
      current = null;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('focusin', onFocusIn);
      backdrop.remove();
    },
  };
}

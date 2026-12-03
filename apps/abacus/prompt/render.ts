// Drawing one prompt token (task 16.2): a little friendly ghost with the Problem's text beside it. The ghost is the Skeleton's own and is
// decorative; the text is real text and is the element's accessible name, so the Problem is never only a picture.
import { BANISH_MS, PROMPT_GHOST_PX } from '../board/constants';
import { ghostSvg } from '../../../skeleton/index';
import { h } from '../../../skeleton/index';
import { iconSvg } from '../../../skeleton/index';
import type { TokenEnd } from './model';

export const BANISHED_TEXT = 'Banished!';

export interface TokenView {
  readonly element: HTMLElement;
  /** Starts the leave. `animate` false leaves it to the caller to remove the token at once. */
  banish(end: TokenEnd, animate: boolean): void;
  destroy(): void;
}

/** One token: the ghost and the text. `reducedMotion` stops the bob (the stylesheet stops it as well under `prefers-reduced-motion`). */
export function renderToken(doc: Document, text: string, reducedMotion: boolean): TokenView {
  const root = h(doc, 'div', 'bones-prompt-token');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', text);
  const ghost = h(doc, 'div', 'bones-prompt-ghost');
  ghost.append(ghostSvg(doc, { expression: 'happy', size: PROMPT_GHOST_PX, reducedMotion }));
  const label = h(doc, 'span', 'bones-prompt-text', text);
  root.append(ghost, label);
  return {
    element: root,
    banish(end, animate) {
      root.classList.add('bones-prompt-token--banishing');
      root.dataset['end'] = end;
      if (end === 'solved') root.classList.add('bones-prompt-token--solved');
      // One fade, played once, as long as BANISH_MS (the stylesheet plays it only where motion is allowed).
      if (animate) root.style.animationDuration = `${BANISH_MS}ms`;
    },
    destroy() {
      root.remove();
    },
  };
}

/** The line that stays after a solved Problem: a check icon and the words "Banished!". Decorative for assistive technology, which hears the live region. */
export function renderBanishedLine(doc: Document): HTMLElement {
  const p = h(doc, 'p', 'bones-prompt-result');
  p.setAttribute('aria-hidden', 'true');
  p.append(iconSvg(doc, 'check'), h(doc, 'span', 'bones-prompt-result-text', BANISHED_TEXT));
  p.hidden = true;
  return p;
}

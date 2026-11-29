import type { LiveRegion } from '../a11y/liveRegion';
import type { Chant } from './chant';
import { renderChant, type ChantView } from './chantView';
import type { RecapFlow, RecapView } from './flow';
import { button } from '../ui/components/button';
import { h } from '../ui/dom';
import { iconSvg } from '../ui/icons';

/** The heading of the recap panel. */
export const RECAP_HEADING = 'Lesson recap';
/** The label shown with a creative text (Req 13.5). Text, so it never relies on colour. */
export const MADE_BY_AI = 'Made by AI';
/** Shown while a creative text is being made; the plain recap is already on screen. */
export const RECAP_WAITING = 'Making a creative recap…';

export interface RecapPanelDeps {
  readonly flow: RecapFlow;
  /** Announces text through the ARIA live region (Req 13.13, 15.5). */
  readonly live: Pick<LiveRegion, 'announce'>;
  /** Reduced_Motion: when true the panel appears without any animation (Req 15.7). */
  readonly reducedMotion: () => boolean;
  /** The coach drawn cheering beside the recap (visual-design Req 16.1). Decorative. */
  readonly character?: Element;
  /**
   * The "chant" controls: the beat and the read-aloud (G3). Shown only when the recap asked for a beat. Closing the recap stops the chant.
   * `label` is the visible text of the start button; `coachName` names the coach in the notes.
   */
  readonly chant?: { readonly controller: Chant; readonly label: string; readonly coachName: string };
  /** Adds the primary "Back to home" action. Without it, "Practise again" is the primary button. */
  readonly onHome?: () => void;
}

export const RECAP_HOME_LABEL = 'Back to home';

export interface RecapPanel {
  readonly element: HTMLElement;
  destroy(): void;
}

let counter = 0;

/**
 * The recap panel (Req 11.6, 11.7, 13.5, 13.13, 15.5). A section with a heading, the recap text, a "Made by AI"
 * label for a creative text, and native "Close" and "Practise again" buttons. Text is set with `textContent` only,
 * so nothing from the Relay is ever read as markup. When it opens, focus moves to the heading; Escape and Close
 * close it and put focus back where it was. The live region announces the plain recap once, and the creative recap
 * once when it replaces it. The panel never animates under Reduced_Motion.
 */
export function renderRecapPanel(doc: Document, root: HTMLElement, deps: RecapPanelDeps): RecapPanel {
  const id = `bones-recap-${++counter}`;
  const section = doc.createElement('section');
  section.className = 'bones-recap bones-panel';
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-modal', 'false');
  section.setAttribute('aria-labelledby', `${id}-title`);
  section.hidden = true;

  const heading = doc.createElement('h2');
  heading.id = `${id}-title`;
  heading.textContent = RECAP_HEADING;
  heading.tabIndex = -1; // focusable by script, not part of the Tab order
  const text = doc.createElement('p');
  text.className = 'bones-recap-text';
  // The badge and the waiting note carry an icon beside their text. The text node is set alone, so the text never changes.
  const badge = h(doc, 'p', 'bones-recap-badge');
  const badgeIcon = h(doc, 'span', 'bones-recap-icon');
  badgeIcon.append(iconSvg(doc, 'spark'));
  badge.append(badgeIcon, doc.createTextNode(MADE_BY_AI));
  badge.hidden = true;
  const waiting = h(doc, 'p', 'bones-recap-waiting');
  waiting.textContent = RECAP_WAITING;
  waiting.hidden = true;
  const waitingRow = h(doc, 'div', 'bones-recap-waiting-row');
  const waitingIcon = h(doc, 'span', 'bones-recap-icon');
  waitingIcon.append(iconSvg(doc, 'hourglass'));
  waitingRow.append(waitingIcon, waiting);
  const actions = h(doc, 'div', 'bones-actions');
  const hasHome = deps.onHome !== undefined;
  const close = button(doc, { label: 'Close', variant: 'secondary' });
  const again = button(doc, { label: 'Practise again', variant: hasHome ? 'secondary' : 'primary' });
  actions.append(close, again);
  if (deps.onHome) {
    const home = deps.onHome;
    actions.append(button(doc, { label: RECAP_HOME_LABEL, variant: 'primary', icon: 'back', onClick: () => home() }));
  }
  const words = h(doc, 'div', 'bones-recap-words');
  const chantView: ChantView | null = deps.chant
    ? renderChant(doc, words, { chant: deps.chant.controller, label: deps.chant.label, coachName: deps.chant.coachName, reducedMotion: deps.reducedMotion })
    : null;
  words.append(heading, text, badge, waitingRow);
  if (chantView) words.append(chantView.element);
  words.append(actions);
  if (deps.character) {
    const art = h(doc, 'div', 'bones-recap-art');
    art.setAttribute('aria-hidden', 'true');
    art.append(deps.character);
    section.append(art);
  }
  section.append(words);
  root.append(section);

  let open = false;
  let announcedPlain = false;
  let announcedCreative = false;
  let opener: Element | null = null;

  const show = (v: RecapView): void => {
    text.textContent = v.text;
    badge.hidden = !v.creative;
    waiting.hidden = v.phase !== 'Requesting';
    waitingIcon.hidden = waiting.hidden;
  };

  const refresh = (): void => {
    const v = deps.flow.view();
    if (v.phase === 'Idle') return;
    if (v.phase === 'Closed') {
      deps.chant?.controller.stop();
      if (open) {
        open = false;
        section.hidden = true;
        if (opener instanceof doc.defaultView!.HTMLElement && doc.contains(opener)) opener.focus();
        opener = null;
      }
      return;
    }
    if (!open) {
      open = true;
      opener = doc.activeElement;
      section.hidden = false;
      // The class only adds a short fade, and only where the person has not asked for less motion (Req 15.7).
      if (!deps.reducedMotion()) section.classList.add('bones-recap-enter');
      else section.classList.remove('bones-recap-enter');
      show(v);
      heading.focus();
    } else show(v);
    chantView?.refresh();
    if (!announcedPlain && !v.creative) {
      announcedPlain = true;
      deps.live.announce(`${RECAP_HEADING}. ${v.text}`);
    }
    if (v.creative && !announcedCreative) {
      announcedCreative = true;
      deps.live.announce(`${MADE_BY_AI}. ${v.text}`);
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    e.preventDefault();
    deps.flow.close();
  };
  close.addEventListener('click', () => deps.flow.close());
  again.addEventListener('click', () => deps.flow.practiseAgain());
  doc.addEventListener('keydown', onKeyDown);
  const unsubscribe = deps.flow.subscribe(refresh);
  refresh();

  return {
    element: section,
    destroy() {
      unsubscribe();
      chantView?.destroy();
      doc.removeEventListener('keydown', onKeyDown);
      section.remove();
    },
  };
}

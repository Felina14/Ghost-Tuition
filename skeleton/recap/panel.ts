import type { LiveRegion } from '../a11y/liveRegion';
import type { RecapFlow, RecapView } from './flow';
import { button } from '../ui/components/button';
import { h } from '../ui/dom';

/** The heading of the recap panel. */
export const RECAP_HEADING = 'Lesson recap';

export interface RecapPanelDeps {
  readonly flow: RecapFlow;
  /** Announces text through the ARIA live region (Req 13.13, 15.5). */
  readonly live: Pick<LiveRegion, 'announce'>;
  /** Reduced_Motion: when true the panel appears without any animation (Req 15.7). */
  readonly reducedMotion: () => boolean;
  /** The coach drawn cheering beside the recap (visual-design Req 16.1). Decorative. */
  readonly character?: Element;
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
 * The recap panel (Req 11.6, 11.7, 13.13, 15.5). A section with a heading, the recap text, and native "Close" and
 * "Practise again" buttons. Text is set with `textContent` only, so nothing is ever read as markup. When it opens, focus moves to the heading; Escape and Close
 * close it and put focus back where it was. The live region announces the recap once. The panel never animates under Reduced_Motion.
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
  words.append(heading, text);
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
  let opener: Element | null = null;

  const show = (v: RecapView): void => {
    text.textContent = v.text;
  };

  const refresh = (): void => {
    const v = deps.flow.view();
    if (v.phase === 'Idle') return;
    if (v.phase === 'Closed') {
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
    if (!announcedPlain) {
      announcedPlain = true;
      deps.live.announce(`${RECAP_HEADING}. ${v.text}`);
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
      doc.removeEventListener('keydown', onKeyDown);
      section.remove();
    },
  };
}

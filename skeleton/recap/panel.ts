import type { LiveRegion } from '../a11y/liveRegion';
import type { RecapFlow, RecapView } from './flow';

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
}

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
  section.className = 'bones-recap';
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
  const badge = doc.createElement('p');
  badge.className = 'bones-recap-badge';
  badge.textContent = MADE_BY_AI;
  badge.hidden = true;
  const waiting = doc.createElement('p');
  waiting.className = 'bones-recap-waiting';
  waiting.textContent = RECAP_WAITING;
  waiting.hidden = true;
  const actions = doc.createElement('div');
  const close = doc.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  const again = doc.createElement('button');
  again.type = 'button';
  again.textContent = 'Practise again';
  actions.append(close, again);
  section.append(heading, text, badge, waiting, actions);
  root.append(section);

  let open = false;
  let announcedPlain = false;
  let announcedCreative = false;
  let opener: Element | null = null;

  const show = (v: RecapView): void => {
    text.textContent = v.text;
    badge.hidden = !v.creative;
    waiting.hidden = v.phase !== 'Requesting';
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
      doc.removeEventListener('keydown', onKeyDown);
      section.remove();
    },
  };
}

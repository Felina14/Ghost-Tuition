import { h } from '../dom';

export interface PanelOptions {
  readonly title: string;
  /** Unique within the page: the heading id the panel is labelled by. */
  readonly titleId: string;
  /** `learner` colours the title with the learner accent (the "You" panel). The title text always says who it is. */
  readonly tone?: 'default' | 'learner';
}

export interface Panel {
  readonly element: HTMLElement;
  readonly heading: HTMLHeadingElement;
  /** Where the panel's content goes. */
  readonly body: HTMLElement;
}

/** A large rounded panel with a heading, labelled by it (Req 5.3). */
export function panel(doc: Document, opts: PanelOptions): Panel {
  const element = h(doc, 'section', `bones-panel${opts.tone === 'learner' ? ' bones-panel--learner' : ''}`);
  const heading = h(doc, 'h2', 'bones-panel-title', opts.title);
  heading.id = opts.titleId;
  element.setAttribute('aria-labelledby', opts.titleId);
  const body = h(doc, 'div', 'bones-panel-body');
  element.append(heading, body);
  return { element, heading, body };
}

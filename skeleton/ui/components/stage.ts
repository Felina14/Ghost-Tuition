import { h } from '../dom';

export interface StageOptions {
  /** A short name for the screen, written to `data-view` so styles and tests can tell screens apart. */
  readonly view: string;
  /** Add the bottom bar (speech bubble and primary action). Lesson-type screens only. */
  readonly bottom?: boolean;
  /** `panels` makes `main` the two-panel grid that stacks below 900px. */
  readonly layout?: 'single' | 'panels';
}

export interface Stage {
  readonly root: HTMLElement;
  readonly header: HTMLElement;
  readonly main: HTMLElement;
  readonly footer: HTMLElement | null;
}

/**
 * The full-height centred frame (Req 6.1, 9.1, 20.3): header, main and optional footer landmarks.
 * The caller puts a Top_Bar in `header` and the screen content in `main`.
 */
export function stage(doc: Document, opts: StageOptions): Stage {
  const root = h(doc, 'div', 'bones-stage');
  root.dataset['view'] = opts.view;
  const header = h(doc, 'header', 'bones-stage-header');
  const main = h(doc, 'main', `bones-main${opts.layout === 'panels' ? ' bones-main--panels' : ''}`);
  const footer = opts.bottom ? h(doc, 'footer', 'bones-bottom') : null;
  root.append(header, main);
  if (footer) root.append(footer);
  return { root, header, main, footer };
}

import { h } from '../dom';
import { DEFAULT_ICON, iconSvg, type IconId } from '../icons';

export interface AppCardOptions {
  readonly title: string;
  /** The one line about the App. */
  readonly description: string;
  /** Who it is for. `null` leaves the line out (Req 12.5). */
  readonly audience: string | null;
  /** Falls back to the default icon. */
  readonly icon?: IconId;
  /** Short notes the App gives about itself (its `lessonNotes`), each shown under the line with a small icon. Absent or empty: none. */
  readonly notes?: readonly string[];
  readonly onStart: () => void;
}

/**
 * One App as a single focusable button: icon, title, one line and who it is for. Its accessible name is its
 * content, so it names the title and the audience (Req 12.2). The App supplies words and an icon id, never markup.
 */
export function appCard(doc: Document, opts: AppCardOptions): HTMLButtonElement {
  const card = h(doc, 'button', 'bones-card');
  card.type = 'button';
  const icon = h(doc, 'span', 'bones-card-icon');
  icon.append(iconSvg(doc, opts.icon ?? DEFAULT_ICON));
  const text = h(doc, 'span', 'bones-card-text');
  text.append(h(doc, 'span', 'bones-card-title', opts.title), h(doc, 'span', 'bones-card-line', opts.description));
  if (opts.audience !== null && opts.audience.trim() !== '') text.append(h(doc, 'span', 'bones-card-audience', opts.audience));
  for (const note of opts.notes ?? []) {
    const row = h(doc, 'span', 'bones-card-note');
    row.append(iconSvg(doc, 'spark'), h(doc, 'span', undefined, note));
    text.append(row);
  }
  card.append(icon, text);
  card.addEventListener('click', () => opts.onStart());
  return card;
}

export const AUTHOR_CARD_TITLE = 'Make your own lesson';
export const AUTHOR_CARD_LINE = 'Record a movement with your camera and save it as a lesson recording.';

/** The "Make your own lesson" card: dashed warm border and a plus icon, so it reads as different from an App (Req 13.1). */
export function authorCard(doc: Document, opts: { readonly onOpen: () => void }): HTMLButtonElement {
  const card = h(doc, 'button', 'bones-card bones-card--author');
  card.type = 'button';
  const icon = h(doc, 'span', 'bones-card-icon');
  icon.append(iconSvg(doc, 'plus'));
  const text = h(doc, 'span', 'bones-card-text');
  text.append(h(doc, 'span', 'bones-card-title', AUTHOR_CARD_TITLE), h(doc, 'span', 'bones-card-line', AUTHOR_CARD_LINE));
  card.append(icon, text);
  card.addEventListener('click', () => opts.onOpen());
  return card;
}

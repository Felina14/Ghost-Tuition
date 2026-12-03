// The DOM for the rows of notes.ts (the several-takes additions, K7, K8). Every row is an icon and its text, so no meaning rests on colour.
// Nothing here is interactive.
import { h } from '../ui/dom';
import { iconSvg } from '../ui/icons';
import type { NoteRow } from './notes';

/** A list of rows, each an icon and its text, or null when there are none. */
export function noteList(doc: Document, rows: readonly NoteRow[], className: string): HTMLUListElement | null {
  if (rows.length === 0) return null;
  const ul = h(doc, 'ul', `bones-note-list ${className}`);
  for (const r of rows) {
    const li = h(doc, 'li', 'bones-note-row');
    li.append(iconSvg(doc, r.icon), h(doc, 'span', 'bones-note-text', r.text));
    ul.append(li);
  }
  return ul;
}

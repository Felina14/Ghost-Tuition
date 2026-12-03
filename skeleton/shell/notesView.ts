// The DOM for the rows of notes.ts (the several-takes additions, K7, K8). Every row is an icon and its text, so no meaning rests on colour; a link
// has its own visible words. Nothing here is interactive except the link.
import { h } from '../ui/dom';
import { iconSvg } from '../ui/icons';
import type { NoteRow, PickerOption } from './notes';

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

/** "Show another signer": a labelled select of the takes, with `selected` chosen. `onPick` gets the position among the loaded takes. */
export function takePicker(doc: Document, options: readonly PickerOption[], selected: number, onPick: (value: number) => void): HTMLLabelElement {
  const label = h(doc, 'label', 'bones-take-picker', 'Show another signer ');
  const select = h(doc, 'select');
  select.name = 'take';
  for (const o of options) {
    const opt = h(doc, 'option', undefined, o.label);
    opt.value = String(o.value);
    select.append(opt);
  }
  select.value = String(selected);
  select.addEventListener('change', () => onPick(Number(select.value)));
  label.append(select);
  return label;
}

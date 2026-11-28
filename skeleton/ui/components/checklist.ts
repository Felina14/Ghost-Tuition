import { h } from '../dom';
import { iconSvg, type AnyIconId } from '../icons';
import { BADGES, type BadgeStatus, statusBadge } from './badge';

export interface ChecklistRow {
  /** Stable key, so an update changes a row in place instead of rebuilding the list. */
  readonly key: string;
  readonly icon: AnyIconId;
  readonly label: string;
  readonly status: BadgeStatus;
  /** Plain words that name the fix, shown only for `attention` rows (Req 14.3). */
  readonly hint?: string;
}

export interface Checklist {
  readonly element: HTMLUListElement;
  /** Updates rows in place. Focus is never moved (Req 14.4). */
  update(rows: readonly ChecklistRow[]): void;
}

/**
 * The calibration checklist (Req 14.1 to 14.4): a real list, one row per step with an icon, a label, a status badge
 * (icon and text) and, when a step needs attention, a hint. Each row's text reads in order as "label, status, hint".
 */
export function calibrationChecklist(doc: Document, label: string, rows: readonly ChecklistRow[]): Checklist {
  const element = h(doc, 'ul', 'bones-checklist');
  element.setAttribute('aria-label', label);
  const byKey = new Map<string, { readonly li: HTMLLIElement; status: BadgeStatus | null; hint: string | undefined }>();

  const render = (row: ChecklistRow): void => {
    let entry = byKey.get(row.key);
    if (!entry) {
      const li = h(doc, 'li', 'bones-check-row bones-part');
      li.dataset['key'] = row.key;
      entry = { li, status: null, hint: undefined };
      byKey.set(row.key, entry);
    }
    if (entry.status === row.status && entry.hint === row.hint && entry.li.isConnected) return;
    entry.status = row.status;
    entry.hint = row.hint;
    const { li } = entry;
    li.dataset['status'] = row.status;
    li.className = `bones-check-row bones-part bones-check-row--${row.status}${row.status === 'done' ? ' bones-part-ok' : ' bones-part-missing'}`;
    const icon = h(doc, 'span', 'bones-check-icon');
    icon.append(iconSvg(doc, row.icon));
    const text = h(doc, 'span', 'bones-check-text');
    text.append(h(doc, 'span', 'bones-check-label', row.label));
    if (row.status === 'attention' && row.hint) text.append(h(doc, 'span', 'bones-check-hint', row.hint));
    li.replaceChildren(icon, text, statusBadge(doc, row.status));
  };

  const update = (next: readonly ChecklistRow[]): void => {
    for (const row of next) render(row);
    const keys = next.map((r) => r.key);
    for (const [k, e] of byKey) if (!keys.includes(k)) (e.li.remove(), byKey.delete(k));
    const want = keys.map((k) => byKey.get(k)!.li);
    // Append in order; nodes already in the right place stay put, so a focused descendant is never moved.
    want.forEach((li, i) => {
      if (element.children[i] !== li) element.insertBefore(li, element.children[i] ?? null);
    });
  };
  update(rows);
  return { element, update };
}

/** The status text a row reads out, for tests and screen-reader summaries. */
export function statusText(status: BadgeStatus): string {
  return BADGES[status].text;
}

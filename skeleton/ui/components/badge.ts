import { h } from '../dom';
import { iconSvg, type UiIconId } from '../icons';

export type BadgeStatus = 'done' | 'attention' | 'waiting';

interface BadgeSpec {
  readonly icon: UiIconId;
  readonly text: string;
}

/** Each status has an icon and a text, so colour only reinforces (Req 3.4, 5.7). */
export const BADGES: Readonly<Record<BadgeStatus, BadgeSpec>> = {
  done: { icon: 'check', text: 'Done' },
  attention: { icon: 'warning', text: 'Needs attention' },
  waiting: { icon: 'hourglass', text: 'Waiting' },
};

export function statusBadge(doc: Document, status: BadgeStatus): HTMLElement {
  const spec = BADGES[status];
  const badge = h(doc, 'span', `bones-badge bones-badge--${status}`);
  badge.append(iconSvg(doc, spec.icon), h(doc, 'span', 'bones-badge-text', spec.text));
  return badge;
}

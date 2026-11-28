// The confusion view of Author_Mode (the several-takes additions, K4): the items of the selected App whose takes look too alike, as a list. Each row says how
// alike in words and with an icon (never colour alone). It is advice only and has no control that changes anything.
import { iconSvg } from '../ui/icons';
import { h } from '../ui/dom';
import { SEVERITY_TEXT, type ConfusionView } from './confusionView';

export const CONFUSION_ADVICE = 'This is advice, not a verdict. It compares the movement of the takes, so two items that differ only in the shape of the hand can be listed here although a lesson tells them apart. You choose what to change.';

/** The words of one row, for the list and for tests. */
export const rowText = (r: ConfusionView['rows'][number]): string => `${SEVERITY_TEXT[r.severity]}: ${r.a} and ${r.b}, distance ${r.distance.toFixed(3)} (closest takes ${r.takeA} and ${r.takeB}).`;

/** Draws the view into `root`, replacing what was there, and returns the heading so the caller can move focus to it. */
export function renderConfusionPanel(doc: Document, root: HTMLElement, view: ConfusionView): HTMLElement {
  const section = h(doc, 'section', 'bones-confusion');
  const heading = h(doc, 'h3', 'bones-confusion-title', 'Items that look too alike');
  heading.tabIndex = -1;
  section.append(heading);
  if (view.compared === 0) section.append(h(doc, 'p', 'bones-note', 'Nothing to compare yet: record takes of at least two items first.'));
  else if (view.rows.length === 0) section.append(h(doc, 'p', 'bones-note', `Compared ${view.compared} pairs of items. None is too alike or close.`));
  else {
    section.append(h(doc, 'p', 'bones-note', `Compared ${view.compared} pairs of items.`));
    const list = h(doc, 'ul', 'bones-confusion-list');
    for (const r of view.rows) {
      const li = h(doc, 'li', `bones-confusion-row bones-confusion-row--${r.severity}`);
      li.append(iconSvg(doc, r.severity === 'too-alike' ? 'warning' : 'light'), h(doc, 'span', undefined, rowText(r)));
      list.append(li);
    }
    section.append(list);
  }
  if (view.notEnoughTakes.length > 0) section.append(h(doc, 'p', 'bones-note', `Not enough takes to compare: ${view.notEnoughTakes.join(', ')}.`));
  section.append(h(doc, 'p', 'bones-note', CONFUSION_ADVICE));
  root.replaceChildren(section);
  return heading;
}

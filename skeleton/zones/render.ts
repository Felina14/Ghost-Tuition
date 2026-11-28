// Drawing the zone guide (task 17.3): labelled outlined bands and an optional labelled line over the camera preview. Static, never takes
// the pointer, and carries its meaning in text and outline as well as colour. The bands use fractions of the box they sit in.
import type { ZoneGuideSpec } from '../types/lesson';
import { h } from '../ui/dom';
import { describeZones, zoneGuide } from './guide';

export interface ZoneGuideView {
  readonly element: HTMLElement;
  /** Shows or hides the whole guide, with the preview it sits on. */
  setHidden(hidden: boolean): void;
  destroy(): void;
}

const pct = (v: number): string => `${Math.round(v * 1e6) / 1e4}%`;

/**
 * Builds the guide. `mirrored` says whether the preview is flipped (it always is in the lesson screen). Each band is a
 * `.bones-zone` with an outline and its text label; the line is a `.bones-zone-line` with a label. A visually hidden
 * paragraph describes all of it for assistive technology, and the drawing itself is hidden from it.
 */
export function renderZoneGuide(doc: Document, zones: ZoneGuideSpec, mirrored: boolean): ZoneGuideView {
  const model = zoneGuide(zones, mirrored);
  const root = h(doc, 'div', 'bones-zones');
  const drawing = h(doc, 'div', 'bones-zones-drawing');
  drawing.setAttribute('aria-hidden', 'true');
  for (const band of model.bands) {
    const el = h(doc, 'div', 'bones-zone');
    el.dataset['index'] = String(band.index);
    el.style.left = pct(band.drawn[0]);
    el.style.width = pct(band.drawn[1] - band.drawn[0]);
    el.append(h(doc, 'span', 'bones-zone-label', band.label));
    drawing.append(el);
  }
  if (model.line) {
    const line = h(doc, 'div', 'bones-zone-line');
    line.style.top = pct(model.line.at);
    line.append(h(doc, 'span', 'bones-zone-line-label', model.line.label));
    drawing.append(line);
  }
  const description = h(doc, 'p', 'bones-sr-only', describeZones(zones));
  root.append(drawing, description);
  return {
    element: root,
    setHidden(hidden) {
      root.hidden = hidden;
    },
    destroy() {
      root.remove();
    },
  };
}

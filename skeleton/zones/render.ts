// Drawing the zone guide (task 17.3): labelled outlined bands and an optional labelled line over the camera preview. Static, never takes
// the pointer, and carries its meaning in text and outline as well as colour. The bands use fractions of the box they sit in.
import { ZONE_FACE_SAFE_TOP } from '../constants';
import type { FrameRect } from '../tracker/convention';
import type { ZoneGuideSpec } from '../types/lesson';
import { h } from '../ui/dom';
import { describeZones, zoneGuide } from './guide';

export interface ZoneGuideView {
  readonly element: HTMLElement;
  /** Shows or hides the whole guide, with the preview it sits on. */
  setHidden(hidden: boolean): void;
  /** Where the camera frame sits inside the box the guide is drawn over (default: the whole box). The bands and the line follow it. */
  setFrameRect(rect: FrameRect): void;
  destroy(): void;
}

const pct = (v: number): string => `${Math.round(v * 1e6) / 1e4}%`;
const WHOLE: FrameRect = { x: 0, y: 0, w: 1, h: 1 };

/**
 * Builds the guide. `mirrored` says whether the preview is flipped. Each band is a `.bones-zone` with an outline and its text label; the line is a
 * `.bones-zone-line` with a label. A visually hidden paragraph describes all of it for assistive technology, and the drawing itself is hidden from it.
 * Bands are placed in the camera frame (`rect`, the whole box unless the frame is letterboxed) and cover only the vertical range the manifest gives, so the
 * drawn zones are the judged zones and the guide stays off the face. A label never sits above ZONE_FACE_SAFE_TOP.
 */
export function renderZoneGuide(doc: Document, zones: ZoneGuideSpec, mirrored: boolean, rect: FrameRect = WHOLE): ZoneGuideView {
  const model = zoneGuide(zones, mirrored);
  const root = h(doc, 'div', 'bones-zones');
  const drawing = h(doc, 'div', 'bones-zones-drawing');
  drawing.setAttribute('aria-hidden', 'true');
  const bandEls: HTMLElement[] = [];
  const labelEls: HTMLElement[] = [];
  for (const band of model.bands) {
    const el = h(doc, 'div', 'bones-zone');
    el.dataset['index'] = String(band.index);
    const label = h(doc, 'span', 'bones-zone-label', band.label);
    el.append(label);
    drawing.append(el);
    bandEls.push(el);
    labelEls.push(label);
  }
  let lineEl: HTMLElement | null = null;
  if (model.line) {
    lineEl = h(doc, 'div', 'bones-zone-line');
    lineEl.append(h(doc, 'span', 'bones-zone-line-label', model.line.label));
    drawing.append(lineEl);
  }
  /** Puts every band and the line where the frame is. Horizontal places come from the convention (`displayBand`), vertical ones from the range. */
  const place = (r: FrameRect): void => {
    const top = r.y + model.range.from * r.h;
    const height = (model.range.to - model.range.from) * r.h;
    model.bands.forEach((band, i) => {
      const el = bandEls[i] as HTMLElement;
      el.style.left = pct(r.x + band.drawn[0] * r.w);
      el.style.width = pct((band.drawn[1] - band.drawn[0]) * r.w);
      el.style.top = pct(top);
      el.style.height = pct(height);
      el.style.bottom = 'auto';
      // A band that starts above the face-safe line keeps its label below that line: the offset is a share of the band's own height.
      const label = labelEls[i] as HTMLElement;
      const offset = top < ZONE_FACE_SAFE_TOP && height > 0 ? (ZONE_FACE_SAFE_TOP - top) / height : 0;
      label.style.position = offset > 0 ? 'absolute' : '';
      label.style.top = offset > 0 ? pct(offset) : '';
    });
    if (lineEl && model.line) lineEl.style.top = pct(r.y + model.line.at * r.h);
  };
  place(rect);
  const description = h(doc, 'p', 'bones-sr-only', describeZones(zones));
  root.append(drawing, description);
  return {
    element: root,
    setHidden(hidden) {
      root.hidden = hidden;
    },
    setFrameRect(next) {
      place(next);
    },
    destroy() {
      root.remove();
    },
  };
}

import { h, svgEl } from '../dom';

/** The decorative live camera image behind the learner skeleton (Req 10.1 to 10.3, 10.5). */
export interface CameraPreview {
  readonly element: HTMLVideoElement;
  /** Shows a stream, or nothing. Setting the same stream again does nothing. */
  setStream(stream: MediaStream | null): void;
  /** Clears `srcObject` first, so no reference keeps a camera track alive, then removes the element. Safe to call twice. */
  destroy(): void;
}

/**
 * A muted, inline, hidden-from-assistive-technology `<video>` that plays the tracker's own stream. It is mirrored and
 * dimmed by CSS only (`.bones-preview`): the landmarks, the checker input and the left and right labels never see it.
 * It never takes focus and opens no camera of its own.
 */
export function cameraPreview(doc: Document): CameraPreview {
  const element = h(doc, 'video', 'bones-preview');
  element.muted = true;
  element.defaultMuted = true;
  element.playsInline = true;
  element.autoplay = true;
  element.setAttribute('muted', '');
  element.setAttribute('playsinline', '');
  element.setAttribute('aria-hidden', 'true');
  element.tabIndex = -1;
  element.disablePictureInPicture = true;
  let current: MediaStream | null = null;
  return {
    element,
    setStream(stream) {
      if (stream === current) return;
      current = stream;
      element.srcObject = stream;
      element.hidden = stream === null;
      if (stream !== null) void element.play?.()?.catch?.(() => undefined);
    },
    destroy() {
      current = null;
      element.srcObject = null;
      element.remove();
    },
  };
}

/** The friendly "no camera here" picture and line shown in the You panel without a camera (Req 10.4). */
export function cameraPlaceholder(doc: Document, text: string): HTMLElement {
  const box = h(doc, 'div', 'bones-preview-placeholder');
  const art = svgEl(doc, 'svg', { viewBox: '0 0 120 80', width: '120', height: '80', fill: 'none', stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'bones-placeholder-art' });
  art.append(
    svgEl(doc, 'rect', { x: '18', y: '18', width: '64', height: '46', rx: '12' }),
    svgEl(doc, 'path', { d: 'M82 34l20-10v32l-20-10z' }),
    svgEl(doc, 'circle', { cx: '42', cy: '38', r: '4', fill: 'currentColor', stroke: 'none' }),
    svgEl(doc, 'circle', { cx: '58', cy: '38', r: '4', fill: 'currentColor', stroke: 'none' }),
    svgEl(doc, 'path', { d: 'M42 50q8 6 16 0' }),
  );
  box.append(art, h(doc, 'p', 'bones-preview-placeholder-text', text));
  return box;
}

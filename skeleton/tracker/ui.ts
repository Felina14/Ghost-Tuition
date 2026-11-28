import type { PartStatus, RequiredPartName } from '../types/frame';

// ---- Permission explanation, denied and no-camera screens (Req 2.1 to 2.4) -------------------

export interface ExplanationView {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
}

/** Shown before the browser asks for camera permission. States that video stays in the browser. */
export const EXPLANATION: ExplanationView = {
  title: 'Bones needs your camera',
  body: 'Bones uses your camera to see you as a skeleton and check your moves. Your video stays in your browser. It is never recorded or sent anywhere.',
  confirmLabel: 'Allow camera',
};

export interface UnavailableView {
  readonly title: string;
  readonly message: string;
  /** The button to continue without the camera, present only where the App provides that path. */
  readonly nonCameraLabel?: string;
}

export function unavailableView(reason: 'denied' | 'no-camera', offerNonCameraPath: boolean): UnavailableView {
  const base =
    reason === 'denied'
      ? { title: 'The camera is unavailable', message: 'Camera access was not allowed, so Bones cannot see you move. You can allow it in your browser settings and try again.' }
      : { title: 'No camera was detected', message: 'Bones could not find a camera it can use. Check that one is connected and not in use by another app.' };
  return offerNonCameraPath ? { ...base, nonCameraLabel: 'Continue without the camera' } : base;
}

// ---- Calibration UI (Req 3.1, 3.2, 3.6 to 3.8, 27.4) ------------------------------------------

const ORDER: readonly RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const LABELS: Record<RequiredPartName, string> = {
  leftShoulder: 'Left shoulder',
  rightShoulder: 'Right shoulder',
  head: 'Head',
  leftHand: 'Left hand',
  rightHand: 'Right hand',
};

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Names the Required_Parts in plain words, for example "your head and hands". */
export function describeRequiredParts(required: readonly RequiredPartName[]): string {
  const has = (p: RequiredPartName): boolean => required.includes(p);
  const words: string[] = [];
  if (has('leftShoulder') && has('rightShoulder')) words.push('shoulders');
  else if (has('leftShoulder')) words.push('left shoulder');
  else if (has('rightShoulder')) words.push('right shoulder');
  if (has('head')) words.push('head');
  if (has('leftHand') && has('rightHand')) words.push('hands');
  else if (has('leftHand')) words.push('left hand');
  else if (has('rightHand')) words.push('right hand');
  return words.length === 0 ? '' : `your ${joinList(words)}`;
}

export function calibrationPrompt(required: readonly RequiredPartName[]): string {
  const what = describeRequiredParts(required);
  if (what === '') return 'Get ready.';
  const plural = what.includes(' and ') || what.includes(', ') || what.endsWith('shoulders') || what.endsWith('hands');
  return `Stand so ${what} ${plural ? 'are' : 'is'} visible.`;
}

export interface PartRow {
  readonly part: RequiredPartName;
  readonly label: string;
  readonly detected: boolean;
  /** Shape cue in addition to colour. */
  readonly icon: '✓' | '✗';
  /** Text cue in addition to colour. */
  readonly text: 'Detected' | 'Not detected';
}

/** One row per Required_Part, in a fixed order. Parts of undeclared landmarkers are omitted. */
export function calibrationRows(required: readonly RequiredPartName[], parts: Readonly<Record<RequiredPartName, PartStatus>>): PartRow[] {
  return ORDER.filter((p) => required.includes(p)).map((part) => {
    const detected = parts[part].detected;
    return { part, label: LABELS[part], detected, icon: detected ? '✓' : '✗', text: detected ? 'Detected' : 'Not detected' };
  });
}

// ---- DOM rendering (thin; checked by hand in a real browser, task 15.13) ----------------------

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

export function renderExplanation(doc: Document, root: HTMLElement, on: { confirm(): void }): void {
  root.replaceChildren();
  const section = el(doc, 'section');
  section.setAttribute('aria-labelledby', 'bones-camera-title');
  const h = el(doc, 'h2', EXPLANATION.title);
  h.id = 'bones-camera-title';
  const button = el(doc, 'button', EXPLANATION.confirmLabel);
  button.type = 'button';
  button.addEventListener('click', on.confirm);
  section.append(h, el(doc, 'p', EXPLANATION.body), button);
  root.append(section);
  button.focus();
}

export function renderUnavailable(doc: Document, root: HTMLElement, view: UnavailableView, on: { retry(): void; nonCamera?(): void }): void {
  root.replaceChildren();
  const section = el(doc, 'section');
  section.setAttribute('role', 'alert');
  const retry = el(doc, 'button', 'Try again');
  retry.type = 'button';
  retry.addEventListener('click', on.retry);
  section.append(el(doc, 'h2', view.title), el(doc, 'p', view.message), retry);
  if (view.nonCameraLabel && on.nonCamera) {
    const alt = el(doc, 'button', view.nonCameraLabel);
    alt.type = 'button';
    alt.addEventListener('click', on.nonCamera);
    section.append(alt);
  }
  root.append(section);
  retry.focus();
}

export interface CalibrationPanel {
  update(parts: Readonly<Record<RequiredPartName, PartStatus>>): void;
}

export function renderCalibration(doc: Document, root: HTMLElement, required: readonly RequiredPartName[]): CalibrationPanel {
  root.replaceChildren();
  const section = el(doc, 'section');
  section.setAttribute('aria-label', 'Calibration');
  const list = el(doc, 'ul');
  list.setAttribute('aria-label', 'Body parts the camera needs to see');
  section.append(el(doc, 'p', calibrationPrompt(required)), list);
  root.append(section);
  return {
    update(parts) {
      list.replaceChildren();
      for (const row of calibrationRows(required, parts)) {
        const li = el(doc, 'li', `${row.icon} ${row.label}: ${row.text}`, row.detected ? 'bones-part bones-part-ok' : 'bones-part bones-part-missing');
        list.append(li);
      }
    },
  };
}

import type { PartStatus, RequiredPartName } from '../types/frame';
import { bonesSvg } from '../ui/characters/bones';
import { button } from '../ui/components/button';
import { calibrationChecklist, type ChecklistRow } from '../ui/components/checklist';
import { panel } from '../ui/components/panel';
import type { AnyIconId } from '../ui/icons';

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

// ---- DOM rendering (built from the shared UI builders; structure checked in jsdom, looks checked by hand) --------

/** The fix for a part the camera cannot see, in plain words (visual-design Req 14.3). */
export const PART_HINTS: Record<RequiredPartName, string> = {
  leftShoulder: 'Step back so I can see both of your shoulders.',
  rightShoulder: 'Step back so I can see both of your shoulders.',
  head: 'Move so your whole head is in the picture.',
  leftHand: 'Hold up your left hand where I can see it.',
  rightHand: 'Hold up your right hand where I can see it.',
};

const PART_ICONS: Record<RequiredPartName, AnyIconId> = { leftShoulder: 'body', rightShoulder: 'body', head: 'face', leftHand: 'hands', rightHand: 'hands' };

/** Checklist rows for the calibration screen. `null` parts means no frame has arrived yet: every row is waiting. */
export function calibrationChecklistRows(required: readonly RequiredPartName[], parts: Readonly<Record<RequiredPartName, PartStatus>> | null): ChecklistRow[] {
  if (parts === null) return ORDER.filter((p) => required.includes(p)).map((part) => ({ key: part, icon: PART_ICONS[part], label: LABELS[part], status: 'waiting' }));
  return calibrationRows(required, parts).map((row) => ({ key: row.part, icon: PART_ICONS[row.part], label: row.label, status: row.detected ? 'done' : 'attention', ...(row.detected ? {} : { hint: PART_HINTS[row.part] }) }));
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

/** A panel with Bones beside the text: the layout of the explanation and unavailable screens. */
function messagePanel(doc: Document, titleText: string, expression: 'happy' | 'thinking', idBase: string): { section: HTMLElement; body: HTMLElement; actions: HTMLElement } {
  const p = panel(doc, { title: titleText, titleId: `${idBase}-title` });
  p.element.classList.add('bones-message');
  const art = el(doc, 'div', undefined, 'bones-message-art');
  art.append(bonesSvg(doc, { expression, size: 120, waving: expression === 'happy' }));
  const actions = el(doc, 'div', undefined, 'bones-actions');
  p.element.prepend(art);
  p.body.append(actions);
  return { section: p.element, body: p.body, actions };
}

export function renderExplanation(doc: Document, root: HTMLElement, on: { confirm(): void }): void {
  root.replaceChildren();
  const m = messagePanel(doc, EXPLANATION.title, 'thinking', 'bones-camera');
  const confirm = button(doc, { label: EXPLANATION.confirmLabel, variant: 'primary', icon: 'camera', onClick: () => on.confirm() });
  m.body.prepend(el(doc, 'p', EXPLANATION.body));
  m.actions.append(confirm);
  root.append(m.section);
  confirm.focus();
}

export function renderUnavailable(doc: Document, root: HTMLElement, view: UnavailableView, on: { retry(): void; nonCamera?(): void }): void {
  root.replaceChildren();
  const m = messagePanel(doc, view.title, 'thinking', 'bones-unavailable');
  m.section.setAttribute('role', 'alert');
  const retry = button(doc, { label: 'Try again', variant: 'primary', onClick: () => on.retry() });
  m.body.prepend(el(doc, 'p', view.message));
  m.actions.append(retry);
  if (view.nonCameraLabel && on.nonCamera) {
    const run = on.nonCamera;
    m.actions.append(button(doc, { label: view.nonCameraLabel, variant: 'secondary', onClick: () => run() }));
  }
  root.append(m.section);
  retry.focus();
}

export interface CalibrationPanel {
  update(parts: Readonly<Record<RequiredPartName, PartStatus>>): void;
  /** Removes the calibration section (calibration is complete, or the screen is left). */
  destroy(): void;
}

export interface CalibrationOptions {
  /** Offers "Skip, use the keyboard" where the App has a path without the camera (Req 14.5). */
  readonly skip?: () => void;
}

export const SKIP_LABEL = 'Skip, use the keyboard';

/**
 * The calibration screen (Req 14.1 to 14.6): the prompt, then the illustrated checklist. Rows start as `waiting`
 * and update in place from each frame, so focus never moves. The rows come from `calibrationRows`, unchanged.
 */
export function renderCalibration(doc: Document, root: HTMLElement, required: readonly RequiredPartName[], opts: CalibrationOptions = {}): CalibrationPanel {
  root.replaceChildren();
  const section = el(doc, 'section', undefined, 'bones-calibration');
  section.setAttribute('aria-label', 'Calibration');
  const list = calibrationChecklist(doc, 'Body parts the camera needs to see', calibrationChecklistRows(required, null));
  list.element.setAttribute('aria-live', 'polite');
  section.append(el(doc, 'p', calibrationPrompt(required), 'bones-calibration-prompt'), list.element);
  if (opts.skip) {
    const skip = opts.skip;
    section.append(button(doc, { label: SKIP_LABEL, variant: 'secondary', onClick: () => skip() }));
  }
  root.append(section);
  return {
    update(parts) {
      list.update(calibrationChecklistRows(required, parts));
    },
    destroy() {
      section.remove();
    },
  };
}

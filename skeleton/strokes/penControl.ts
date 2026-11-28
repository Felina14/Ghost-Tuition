import { PEN_KEY } from '../constants';
import type { AirPenController, AirPenView } from './airPenController';

/** The message shown while the pen is down and the pen hand cannot be seen (Req 3.9). */
export const PEN_HAND_NOT_VISIBLE = 'Pen hand not visible';

export interface PenControlModel {
  /** The state in words, so it never relies on colour (Req 3.10). */
  readonly label: 'Pen down' | 'Pen up';
  /** A text icon that changes shape with the state. */
  readonly icon: string;
  readonly pressed: boolean;
  /** Non-empty only while the pen is down, the lesson is running and the pen hand is not detected. */
  readonly hint: string;
}

/** What the Pen_Control shows for a view (pure, so it needs no DOM). */
export function penControlModel(view: AirPenView): PenControlModel {
  return {
    label: view.penDown ? 'Pen down' : 'Pen up',
    icon: view.penDown ? '✎' : '○',
    pressed: view.penDown,
    hint: view.penDown && view.active && !view.handVisible ? PEN_HAND_NOT_VISIBLE : '',
  };
}

/** True for a key event the Pen_Control must leave alone: typing in a field, or a shortcut with a modifier. */
export function ignoresPenKey(e: { readonly target: EventTarget | null; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean }): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = t?.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable === true;
}

export interface PenControl {
  readonly element: HTMLElement;
  destroy(): void;
}

/**
 * The Pen_Control (Req 3.10): a native button with `aria-pressed` and a text label and icon that state the pen's
 * state, and the key P. Holding P draws while it is held; activating the button (click, Enter or Space, or a tap)
 * toggles the pen. P is ignored while a text field has focus and with Ctrl, Meta or Alt. A message with an icon says
 * "Pen hand not visible" while the pen is down and the hand cannot be seen. The key listener is on the document,
 * so the key works wherever focus is, and is removed on destroy.
 */
export function renderPenControl(doc: Document, root: HTMLElement, controller: AirPenController): PenControl {
  const wrap = doc.createElement('div');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Air pen');
  const button = doc.createElement('button');
  button.type = 'button';
  const icon = doc.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  const label = doc.createElement('span');
  button.append(icon, doc.createTextNode(' '), label);
  const keyHint = doc.createElement('span');
  keyHint.textContent = ` (hold ${PEN_KEY.toUpperCase()} to write)`;
  const message = doc.createElement('p');
  message.setAttribute('role', 'status');
  wrap.append(button, keyHint, message);
  root.append(wrap);

  let heldByKey = false;

  const refresh = (): void => {
    const m = penControlModel(controller.view());
    icon.textContent = m.icon;
    label.textContent = m.label;
    button.setAttribute('aria-pressed', String(m.pressed));
    message.replaceChildren();
    if (m.hint.length > 0) {
      const i = doc.createElement('span');
      i.setAttribute('aria-hidden', 'true');
      i.textContent = '⚠ ';
      message.append(i, doc.createTextNode(m.hint));
    }
  };

  button.addEventListener('click', () => {
    heldByKey = false;
    controller.setPen(!controller.view().penDown);
  });

  const isPen = (e: KeyboardEvent): boolean => e.key.toLowerCase() === PEN_KEY;
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!isPen(e) || e.repeat || ignoresPenKey(e)) return;
    // If the pen is already down (toggled with the button) a key press changes nothing, so its release cannot lift it.
    if (controller.view().penDown) return;
    heldByKey = true;
    controller.setPen(true);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (!isPen(e) || !heldByKey) return;
    heldByKey = false;
    controller.setPen(false);
  };
  // A key released while the window is not focused sends no keyup: lift the pen so it can never stay stuck down.
  const onBlur = (): void => {
    if (!heldByKey) return;
    heldByKey = false;
    controller.setPen(false);
  };
  const win = doc.defaultView;
  doc.addEventListener('keydown', onKeyDown);
  doc.addEventListener('keyup', onKeyUp);
  win?.addEventListener('blur', onBlur);
  const unsubscribe = controller.subscribe(refresh);
  refresh();

  return {
    element: wrap,
    destroy() {
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('keyup', onKeyUp);
      win?.removeEventListener('blur', onBlur);
      unsubscribe();
      wrap.remove();
    },
  };
}

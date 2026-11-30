import { h } from '../dom';

/**
 * The switch that turns an optional camera path on and off ("Air mode (beta)"): a native button with `role="switch"` and `aria-checked`, so Space and Enter work
 * and it has a visible focus ring. The state is shown as text ("On" or "Off") and by the knob's place, never by colour alone. One sentence says why the camera is
 * needed, and it is on screen before any permission request (theme.md); the switch is off until the learner turns it on.
 */
export interface AirSwitchOptions {
  /** The name of the switch, for example "Air mode (beta)". Also its accessible name. */
  readonly label: string;
  /** One sentence on why the camera is needed. */
  readonly reason: string;
  /** The learner asked for a state. The caller decides, and answers with `setOn`. */
  readonly onToggle: (next: boolean) => void;
}

export interface AirSwitch {
  readonly element: HTMLElement;
  /** Shows the state. The switch never changes it by itself, so it always matches what the page really does. */
  setOn(on: boolean): void;
  isOn(): boolean;
  destroy(): void;
}

let counter = 0;

export function airSwitch(doc: Document, opts: AirSwitchOptions): AirSwitch {
  const id = `bones-air-switch-${++counter}`;
  const element = h(doc, 'div', 'bones-air-switch');
  const button = h(doc, 'button', 'bones-air-switch-button');
  button.type = 'button';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', 'false');
  button.setAttribute('aria-label', opts.label);
  button.setAttribute('aria-describedby', `${id}-reason`);
  const knob = h(doc, 'span', 'bones-air-switch-knob');
  knob.setAttribute('aria-hidden', 'true');
  const label = h(doc, 'span', 'bones-air-switch-label', opts.label);
  const state = h(doc, 'span', 'bones-air-switch-state', 'Off');
  button.append(knob, label, state);
  const reason = h(doc, 'p', 'bones-air-switch-reason', opts.reason);
  reason.id = `${id}-reason`;
  element.append(button, reason);
  let on = false;
  button.addEventListener('click', () => opts.onToggle(!on));
  return {
    element,
    setOn(next) {
      on = next;
      button.setAttribute('aria-checked', String(next));
      state.textContent = next ? 'On' : 'Off';
      element.dataset['on'] = String(next);
    },
    isOn: () => on,
    destroy() {
      element.remove();
    },
  };
}

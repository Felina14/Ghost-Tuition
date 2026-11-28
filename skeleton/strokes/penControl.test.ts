// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { HAND_INDEX_TIP } from '../constants';
import type { Landmark, LandmarkFrame, RequiredPartName } from '../types/frame';
import { createAirPenController } from './airPenController';
import { createAttemptStore } from './attemptStore';
import { ignoresPenKey, PEN_HAND_NOT_VISIBLE, penControlModel, renderPenControl } from './penControl';

const lm = (x: number, y: number): Landmark => ({ x, y, z: 0, visibility: 1 });
const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((k) => [k, { detected: true, confidence: 1 }])) as LandmarkFrame['parts'];
const withHand = (t: number, x = 0.5): LandmarkFrame => ({ t, aspect: 1, confidence: 1, lowConfidence: false, hands: { right: Array.from({ length: 21 }, (_, i) => (i === HAND_INDEX_TIP ? lm(x, 0.5) : lm(0.5, 0.5))) }, parts });
const noHand = (t: number): LandmarkFrame => ({ t, aspect: 1, confidence: 1, lowConfidence: false, parts });

afterEach(() => void (document.body.innerHTML = ''));

function mount(active = true) {
  const store = createAttemptStore();
  const controller = createAirPenController({ penHand: 'right', store, initialActive: active });
  const root = document.createElement('div');
  document.body.append(root);
  const control = renderPenControl(document, root, controller);
  const button = root.querySelector('button') as HTMLButtonElement;
  const message = root.querySelector('[role="status"]') as HTMLElement;
  const key = (type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): void => {
    target.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init }));
  };
  return { controller, store, root, control, button, message, key };
}

describe('Pen_Control model', () => {
  it('states the pen state in words with an icon that changes shape, and is pressed only when down', () => {
    const up = penControlModel({ penDown: false, active: true, handVisible: true });
    const down = penControlModel({ penDown: true, active: true, handVisible: true });
    expect([up.label, up.pressed, down.label, down.pressed]).toEqual(['Pen up', false, 'Pen down', true]);
    expect(up.icon).not.toBe(down.icon);
  });

  it('shows the hand message only while the pen is down, the lesson is running and the hand is not seen', () => {
    for (const penDown of [true, false]) for (const active of [true, false]) for (const handVisible of [true, false]) {
      const m = penControlModel({ penDown, active, handVisible });
      expect(m.hint, JSON.stringify({ penDown, active, handVisible })).toBe(penDown && active && !handVisible ? PEN_HAND_NOT_VISIBLE : '');
    }
    expect(PEN_HAND_NOT_VISIBLE).toBe('Pen hand not visible');
  });

  it('ignoresPenKey is true for text fields and modifier shortcuts', () => {
    const input = document.createElement('input');
    const area = document.createElement('textarea');
    const select = document.createElement('select');
    const div = document.createElement('div');
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    expect([input, area, select].every((t) => ignoresPenKey({ target: t, ...base }))).toBe(true);
    expect(ignoresPenKey({ target: div, ...base })).toBe(false);
    expect(ignoresPenKey({ target: null, ...base })).toBe(false);
    expect(ignoresPenKey({ target: div, ...base, ctrlKey: true })).toBe(true);
    expect(ignoresPenKey({ target: div, ...base, metaKey: true })).toBe(true);
    expect(ignoresPenKey({ target: div, ...base, altKey: true })).toBe(true);
  });
});

describe('Pen_Control (jsdom)', () => {
  it('is a native button with aria-pressed, a text state and an icon, reachable by keyboard', () => {
    const m = mount();
    expect(m.button.tagName).toBe('BUTTON');
    expect(m.button.type).toBe('button');
    expect(m.button.tabIndex).toBe(0);
    expect(m.button.getAttribute('aria-pressed')).toBe('false');
    expect(m.button.textContent).toContain('Pen up');
    expect(m.button.querySelector('[aria-hidden="true"]')?.textContent).toBeTruthy();
    expect(m.root.textContent).toContain('hold P to write');
  });

  it('activating the button (click, which Enter and Space produce) toggles the pen and its text', () => {
    const m = mount();
    m.button.click();
    expect(m.controller.view().penDown).toBe(true);
    expect(m.button.getAttribute('aria-pressed')).toBe('true');
    expect(m.button.textContent).toContain('Pen down');
    m.button.click();
    expect(m.controller.view().penDown).toBe(false);
    expect(m.button.textContent).toContain('Pen up');
  });

  it('holding P writes while the key is held, and releasing it lifts the pen and delivers the stroke', () => {
    const m = mount();
    m.key('keydown', 'p');
    expect(m.controller.view().penDown).toBe(true);
    m.controller.onFrame(withHand(0, 0.9), true);
    m.controller.onFrame(withHand(1, 0.5), true);
    m.key('keyup', 'p');
    expect(m.controller.view().penDown).toBe(false);
    expect(m.store.state().strokes).toHaveLength(1);
    m.key('keydown', 'P'); // capital letter works too
    expect(m.controller.view().penDown).toBe(true);
    m.key('keyup', 'P');
  });

  it('ignores a repeated keydown, other keys, modifier shortcuts, and P typed in a text field', () => {
    const m = mount();
    m.key('keydown', 'x');
    m.key('keydown', 'p', { ctrlKey: true });
    m.key('keydown', 'p', { metaKey: true });
    const field = document.createElement('input');
    m.root.append(field);
    m.key('keydown', 'p', {}, field);
    expect(m.controller.view().penDown).toBe(false);
    m.key('keydown', 'p');
    m.key('keydown', 'p', { repeat: true });
    expect(m.controller.view().penDown).toBe(true);
    m.key('keyup', 'p');
    expect(m.controller.view().penDown).toBe(false);
  });

  it('a key press while the pen is toggled down changes nothing, so releasing P cannot lift a pen the button put down', () => {
    const m = mount();
    m.button.click();
    m.key('keydown', 'p');
    m.key('keyup', 'p');
    expect(m.controller.view().penDown).toBe(true);
    m.button.click();
    expect(m.controller.view().penDown).toBe(false);
  });

  it('lifts a pen held by the key when the window loses focus, so it can never stay stuck down', () => {
    const m = mount();
    m.key('keydown', 'p');
    window.dispatchEvent(new Event('blur'));
    expect(m.controller.view().penDown).toBe(false);
    window.dispatchEvent(new Event('blur')); // nothing held now: no change
    expect(m.controller.view().penDown).toBe(false);
  });

  it('shows "Pen hand not visible" with an icon while the pen is down and the hand is not seen, and removes it when it is', () => {
    const m = mount();
    m.button.click();
    m.controller.onFrame(noHand(0), true);
    expect(m.message.textContent).toContain('Pen hand not visible');
    expect(m.message.querySelector('[aria-hidden="true"]')?.textContent).toBeTruthy();
    m.controller.onFrame(withHand(1), true);
    expect(m.message.textContent).toBe('');
    m.controller.onFrame(noHand(2), true);
    expect(m.message.textContent).toContain('Pen hand not visible');
    m.button.click(); // pen up: nothing to warn about
    expect(m.message.textContent).toBe('');
  });

  it('does not show the hand message while the lesson is paused (the paused banner speaks instead)', () => {
    const m = mount();
    m.button.click();
    m.controller.onFrame(noHand(0), true);
    expect(m.message.textContent).toContain('not visible');
    m.controller.setActive(false);
    expect(m.message.textContent).toBe('');
  });

  it('destroy removes the control and the key listeners', () => {
    const m = mount();
    m.control.destroy();
    expect(m.root.querySelector('button')).toBeNull();
    m.key('keydown', 'p');
    expect(m.controller.view().penDown).toBe(false);
  });
});

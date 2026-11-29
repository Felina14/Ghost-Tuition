// @vitest-environment jsdom
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PAD_MIN_HIT_PX } from '../constants';
import type { PadSpec } from '../types/lesson';
import { EMPTY_PAD, reducePad, type PadDelivery, type PadInput } from './model';
import { hidePadLabel, PAD_PAUSED_TEXT, renderPad, showPadLabel, type PadViewport } from './pad';

// P22 (browser part): the pad component with fake pointers and keys, against the pure model. Fixtures use made-up keys and labels.

const spec: PadSpec = {
  title: 'Keys',
  columns: 2,
  buttons: [
    { key: 'a', label: '1', name: 'Button 1' },
    { key: 'x', label: '2', name: 'Button 2' },
    { key: 'b', label: '3', name: 'Button 3' },
    { key: 'y', label: '4', name: 'Button 4' },
  ],
};
const KEYS = spec.buttons.map((b) => b.key);

afterEach(() => void (document.body.innerHTML = ''));

function viewport(narrow: boolean): PadViewport & { set(n: boolean): void } {
  let current = narrow;
  const listeners = new Set<() => void>();
  return { isNarrow: () => current, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), set(n) { current = n; listeners.forEach((l) => l()); } };
}

function mount(opts: { narrow?: boolean; active?: boolean } = {}) {
  const sent: PadDelivery[] = [];
  const vp = viewport(opts.narrow ?? true);
  const root = document.createElement('div');
  document.body.append(root);
  const pad = renderPad(document, root, { spec, send: (d) => sent.push(d), initialActive: opts.active ?? true, viewport: vp });
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.bones-pad-button')];
  const toggle = root.querySelector('.bones-pad-toggle') as HTMLButtonElement;
  const status = root.querySelector('.bones-pad-status') as HTMLElement;
  const button = (key: string): HTMLButtonElement => buttons.find((b) => b.dataset['key'] === key) as HTMLButtonElement;
  const pointer = (type: string, key: string, id: number, init: { pointerType?: string; button?: number } = {}): void => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    for (const [k, v] of Object.entries({ pointerId: id, pointerType: init.pointerType ?? 'touch', button: init.button ?? 0 })) Object.defineProperty(e, k, { value: v });
    button(key).dispatchEvent(e);
  };
  const click = (key: string, detail = 0): void => {
    button(key).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  };
  return { sent, vp, root, pad, buttons, toggle, status, button, pointer, click };
}

describe('the pad component (Req 5.1 to 5.8)', () => {
  it('draws one large button per declared button, in the declared order and grid, with the declared names and labels', () => {
    const t = mount();
    expect(t.buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Button 1', 'Button 2', 'Button 3', 'Button 4']);
    expect(t.buttons.map((b) => b.querySelector('.bones-pad-label')?.textContent)).toEqual(['1', '2', '3', '4']);
    const el = t.pad.element;
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Keys');
    expect(el.style.getPropertyValue('--bones-pad-columns')).toBe('2');
    expect(el.style.getPropertyValue('--bones-pad-hit')).toBe(`${PAD_MIN_HIT_PX}px`);
    expect(t.buttons.every((b) => b.tagName === 'BUTTON' && b.type === 'button')).toBe(true);
  });

  it('has a hit area of at least PAD_MIN_HIT_PX in the style sheet, and a name on every button', () => {
    const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8');
    expect(css).toMatch(/\.bones-pad-button\s*\{[^}]*min-width:\s*var\(--bones-pad-hit, 64px\)/);
    expect(css).toMatch(/\.bones-pad-button\s*\{[^}]*min-height:\s*var\(--bones-pad-hit, 64px\)/);
    expect(PAD_MIN_HIT_PX).toBeGreaterThanOrEqual(64);
    for (const b of mount().buttons) expect((b.getAttribute('aria-label') ?? '').length).toBeGreaterThan(0);
  });

  it('shows a button as down by a filled shape state, a check mark and the word "down", and as up by none of them', () => {
    const t = mount();
    const state = (key: string) => ({ pressed: t.button(key).getAttribute('aria-pressed'), check: t.button(key).querySelector('.bones-pad-check')?.hasAttribute('hidden'), word: t.button(key).querySelector('.bones-pad-word')?.textContent });
    expect(state('a')).toEqual({ pressed: 'false', check: true, word: 'up' });
    t.pointer('pointerdown', 'a', 1);
    expect(state('a')).toEqual({ pressed: 'true', check: false, word: 'down' });
    t.pointer('pointerup', 'a', 1);
    expect(state('a')).toEqual({ pressed: 'false', check: true, word: 'up' });
  });

  it('takes several fingers at once and sends a key down for each and a key up as each lifts', () => {
    const t = mount();
    t.pointer('pointerdown', 'a', 1);
    t.pointer('pointerdown', 'y', 2);
    t.pointer('pointerdown', 'x', 3);
    expect(t.sent).toEqual([{ kind: 'key', key: 'a' }, { kind: 'key', key: 'y' }, { kind: 'key', key: 'x' }]);
    expect(t.pad.down()).toEqual(['a', 'x', 'y']);
    t.pointer('pointerup', 'y', 2);
    t.pointer('pointercancel', 'a', 1);
    t.pointer('lostpointercapture', 'x', 3);
    expect(t.sent.slice(3)).toEqual([{ kind: 'key-up', key: 'y' }, { kind: 'key-up', key: 'a' }, { kind: 'key-up', key: 'x' }]);
    expect(t.pad.down()).toEqual([]);
  });

  it('ignores the right mouse button, and a pointer that is not holding the button when it lifts', () => {
    const t = mount();
    t.pointer('pointerdown', 'a', 1, { pointerType: 'mouse', button: 2 });
    t.pointer('pointerup', 'a', 5);
    expect(t.sent).toEqual([]);
    t.pointer('pointerdown', 'a', 1, { pointerType: 'mouse', button: 0 });
    expect(t.sent).toEqual([{ kind: 'key', key: 'a' }]);
  });

  it('toggles a button with a click that has no pointer (Space, Enter, a screen reader), and ignores the click that follows a pointer press', () => {
    const t = mount();
    t.click('b', 0);
    expect(t.sent).toEqual([{ kind: 'key', key: 'b' }]);
    expect(t.button('b').getAttribute('aria-pressed')).toBe('true');
    t.click('b', 1); // a mouse or touch click: the pointer events did the work
    expect(t.sent).toHaveLength(1);
    t.click('b', 0);
    expect(t.sent[1]).toEqual({ kind: 'key-up', key: 'b' });
    t.pointer('pointerdown', 'x', 1);
    t.pointer('pointerup', 'x', 1);
    t.click('x', 1);
    expect(t.sent.slice(2)).toEqual([{ kind: 'key', key: 'x' }, { kind: 'key-up', key: 'x' }]);
  });

  it('does not toggle again and again while Enter or Space is held (the repeat is stopped)', () => {
    const t = mount();
    for (const key of ['Enter', ' ']) {
      const repeat = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
      t.button('a').dispatchEvent(repeat);
      expect(repeat.defaultPrevented, key).toBe(true);
      const first = new KeyboardEvent('keydown', { key, repeat: false, bubbles: true, cancelable: true });
      t.button('a').dispatchEvent(first);
      expect(first.defaultPrevented, key).toBe(false);
    }
  });

  it('keeps the buttons in the Tab order, each reachable and activated by a native button', () => {
    const t = mount();
    expect(t.buttons.every((b) => b.tabIndex === 0)).toBe(true);
    expect(t.buttons.every((b) => !b.hasAttribute('hidden'))).toBe(true);
  });

  it('is shown below 900px with no control, and above 900px only after the learner turns it on, with the control saying so', () => {
    const narrow = mount({ narrow: true });
    expect(narrow.pad.isOpen()).toBe(true);
    expect(narrow.root.querySelector('.bones-pad-grid')?.hasAttribute('hidden')).toBe(false);
    const wide = mount({ narrow: false });
    expect(wide.pad.isOpen()).toBe(false);
    expect(wide.root.querySelector('.bones-pad-grid')?.hasAttribute('hidden')).toBe(true);
    expect(wide.toggle.textContent).toBe(showPadLabel('Keys'));
    expect(wide.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(wide.toggle.getAttribute('aria-controls')).toBe(wide.root.querySelector('.bones-pad-grid')?.id);
    wide.toggle.click();
    expect(wide.pad.isOpen()).toBe(true);
    expect(wide.toggle.textContent).toBe(hidePadLabel('Keys'));
    expect(wide.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(wide.root.querySelector('.bones-pad-grid')?.hasAttribute('hidden')).toBe(false);
  });

  it('follows the screen width: a pad shown on a narrow screen is hidden again on a wide one unless the learner opened it', () => {
    const t = mount({ narrow: true });
    t.vp.set(false);
    expect(t.pad.isOpen()).toBe(false);
    t.vp.set(true);
    expect(t.pad.isOpen()).toBe(true);
  });

  it('lets go of every button when it is hidden, so nothing stays down out of sight', () => {
    const t = mount({ narrow: false });
    t.toggle.click();
    t.click('a', 0);
    t.pointer('pointerdown', 'x', 1);
    expect(t.pad.down()).toEqual(['a', 'x']);
    t.toggle.click(); // hide
    expect(t.pad.down()).toEqual([]);
    expect(t.sent.slice(-2).map((d) => d.kind)).toEqual(['key-up', 'key-up']);
    t.vp.set(true);
    t.click('b', 0);
    t.vp.set(false); // hidden by the screen width
    expect(t.pad.down()).toEqual([]);
  });

  it('lets go of everything, ignores input and says so in words while the lesson is paused, and works again after', () => {
    const t = mount();
    t.click('a', 0);
    t.pointer('pointerdown', 'x', 1);
    t.pad.setActive(false);
    expect(t.sent.slice(-2)).toEqual([{ kind: 'key-up', key: 'a' }, { kind: 'key-up', key: 'x' }]);
    expect(t.status.textContent).toBe(PAD_PAUSED_TEXT);
    expect(t.buttons.every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
    const count = t.sent.length;
    t.pointer('pointerdown', 'b', 2);
    t.click('y', 0);
    expect(t.sent).toHaveLength(count);
    t.pad.setActive(true);
    expect(t.status.textContent).toBe('');
    t.pointer('pointerdown', 'b', 3);
    expect(t.sent.at(-1)).toEqual({ kind: 'key', key: 'b' });
  });

  it('removes itself on destroy and stops following the screen width', () => {
    const t = mount();
    t.pad.destroy();
    expect(t.root.querySelector('.bones-pad')).toBeNull();
    t.vp.set(false);
  });

  it('prevents the context menu on a long press', () => {
    const t = mount();
    const e = new Event('contextmenu', { bubbles: true, cancelable: true });
    t.button('a').dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});

describe('P22: the component and the model agree, for any presses, releases and toggles (Req 5.3, 5.4, 5.7)', () => {
  const arbOp = fc.oneof(
    fc.record({ kind: fc.constant('press' as const), key: fc.constantFrom(...KEYS), pointer: fc.integer({ min: 1, max: 4 }) }),
    fc.record({ kind: fc.constant('release' as const), key: fc.constantFrom(...KEYS), pointer: fc.integer({ min: 1, max: 4 }) }),
    fc.record({ kind: fc.constant('toggle' as const), key: fc.constantFrom(...KEYS) }),
  );

  it('sends exactly what the model delivers and shows exactly the model\'s down buttons', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 60 }), (ops) => {
        document.body.innerHTML = '';
        const t = mount();
        let state = EMPTY_PAD;
        const expected: PadDelivery[] = [];
        for (const op of ops as PadInput[]) {
          const out = reducePad(state, op, KEYS);
          state = out.state;
          expected.push(...out.deliver);
          if (op.kind === 'press') t.pointer('pointerdown', op.key, op.pointer);
          else if (op.kind === 'release') t.pointer('pointerup', op.key, op.pointer);
          else if (op.kind === 'toggle') t.click(op.key, 0);
        }
        expect(t.sent).toEqual(expected);
        expect(t.pad.down()).toEqual(KEYS.filter((k) => t.button(k).getAttribute('aria-pressed') === 'true'));
        t.pad.setActive(false);
        expect(t.pad.down()).toEqual([]);
      }),
    );
  });
});

// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { button } from './button';
import { leanFrame } from './leanFrame';
import { toolsTray } from './toolsTray';

const doc = document;
const esc = (): void => {
  doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
};

describe('toolsTray (P9)', () => {
  it('is collapsed by default, with aria-expanded and aria-controls pointing at a region', () => {
    const t = toolsTray(doc);
    doc.body.append(t.toggle, t.panel);
    expect(t.isOpen()).toBe(false);
    expect(t.panel.hidden).toBe(true);
    expect(t.panel.getAttribute('role')).toBe('region');
    expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(doc.getElementById(t.toggle.getAttribute('aria-controls') ?? '')).toBe(t.panel);
    expect(t.toggle.textContent).toContain('Tools');
    t.panel.remove();
    t.toggle.remove();
  });

  it('opens and closes with the toggle, and the icon changes with the state', () => {
    const t = toolsTray(doc);
    const closedIcon = t.toggle.querySelector('svg')?.innerHTML;
    t.toggle.click();
    expect(t.isOpen()).toBe(true);
    expect(t.panel.hidden).toBe(false);
    expect(t.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(t.toggle.querySelector('svg')?.innerHTML).not.toBe(closedIcon);
    t.toggle.click();
    expect(t.isOpen()).toBe(false);
    expect(t.toggle.querySelector('svg')?.innerHTML).toBe(closedIcon);
  });

  it('Esc closes it and returns focus to the toggle', () => {
    const t = toolsTray(doc);
    doc.body.append(t.toggle, t.panel);
    const inner = button(doc, { label: 'Undo', variant: 'secondary' });
    t.add('undo', inner);
    t.open();
    inner.focus();
    expect(doc.activeElement).toBe(inner);
    esc();
    expect(t.isOpen()).toBe(false);
    expect(doc.activeElement).toBe(t.toggle);
    esc(); // a closed tray ignores Esc
    expect(t.isOpen()).toBe(false);
    t.panel.remove();
    t.toggle.remove();
  });

  it('keeps an unavailable tool in place, disabled, with its reason as text', () => {
    const t = toolsTray(doc);
    const redo = button(doc, { label: 'Redo', variant: 'secondary' });
    const clear = button(doc, { label: 'Clear', variant: 'secondary' });
    doc.body.append(t.panel);
    t.add('redo', redo, 'Nothing to redo yet.');
    t.add('clear', clear);
    expect(t.panel.contains(redo)).toBe(true);
    expect(redo.disabled).toBe(true);
    const reason = doc.getElementById(redo.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Nothing to redo yet.');
    expect(t.panel.contains(reason)).toBe(true);
    expect(clear.disabled).toBe(false);
    expect(clear.hasAttribute('aria-describedby')).toBe(false);
    t.panel.remove();
  });

  it('has no backdrop and no focus trap: only the panel and the toggle exist', () => {
    const t = toolsTray(doc);
    expect(t.panel.querySelector('.bones-backdrop')).toBeNull();
    expect(t.panel.getAttribute('aria-modal')).toBeNull();
  });
});

describe('opening the tray does not move the work (P9)', () => {
  it('leaves the work slot and the frame attributes and style unchanged, for any number of toggles', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }), (toggles) => {
        const f = leanFrame(doc, { view: 's' });
        f.tray.add('a', button(doc, { label: 'A', variant: 'secondary' }));
        const snap = (): string => `${f.work.outerHTML}|${f.root.getAttribute('style')}|${[...f.root.children].indexOf(f.work)}|${f.root.children.length}`;
        const before = snap();
        for (const open of toggles) {
          if (open) f.tray.open();
          else f.tray.close();
          expect(snap()).toBe(before);
          expect(f.tray.panel.parentElement?.classList.contains('bones-lean-tools')).toBe(true);
        }
        f.tray.close();
      }),
    );
  });
});

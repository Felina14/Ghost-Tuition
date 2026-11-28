// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { accessibleName, operables } from '../../../tests/fixtures/accessibleName';
import { button, primaryButtons } from './button';

describe('button', () => {
  it('builds a pill button of the chosen variant with visible text as its name', () => {
    for (const variant of ['primary', 'secondary', 'icon'] as const) {
      const b = button(document, { label: 'Start', variant });
      expect(b.type).toBe('button');
      expect(b.classList.contains(`bones-btn--${variant}`)).toBe(true);
      expect(accessibleName(b)).toBe('Start');
    }
  });

  it('an icon button may use an aria-label, and its icon is hidden from assistive technology', () => {
    const b = button(document, { variant: 'icon', icon: 'pause', ariaLabel: 'Pause' });
    expect(accessibleName(b)).toBe('Pause');
    expect(b.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('P7: throws instead of making a nameless button', () => {
    expect(() => button(document, { variant: 'primary' })).toThrow(/aria-label/);
    expect(() => button(document, { label: '   ', variant: 'icon', icon: 'play' })).toThrow();
    expect(() => button(document, { label: '', ariaLabel: ' ', variant: 'icon' })).toThrow();
  });

  it('runs onClick, and exposes toggle state', () => {
    const onClick = vi.fn();
    const b = button(document, { label: 'Voice', variant: 'icon', pressed: true, onClick });
    b.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(button(document, { label: 'x', variant: 'secondary' }).hasAttribute('aria-pressed')).toBe(false);
  });

  it('a disabled button stays in the page and shows its reason as text', () => {
    const host = document.createElement('div');
    const b = button(document, { label: 'Next', variant: 'primary', disabled: true, disabledReason: 'Finish this step first' });
    host.append(b);
    expect(host.contains(b)).toBe(true);
    expect(b.disabled).toBe(true);
    expect(b.textContent).toContain('Finish this step first');
    expect(accessibleName(b)).toContain('Finish this step first');
    const onClick = vi.fn();
    const d = button(document, { label: 'Go', variant: 'primary', disabled: true, onClick });
    d.click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('primaryButtons finds the primary ones, so a screen can assert it has one', () => {
    const root = document.createElement('div');
    root.append(button(document, { label: 'A', variant: 'secondary' }), button(document, { label: 'B', variant: 'primary' }), button(document, { label: 'C', variant: 'icon', ariaLabel: 'C' }));
    expect(primaryButtons(root)).toHaveLength(1);
    expect(operables(root).every((e) => accessibleName(e) !== '')).toBe(true);
  });
});

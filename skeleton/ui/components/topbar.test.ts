// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../../tests/fixtures/accessibleName';
import { topBar, type BarControl, type BarControlId } from './topbar';

const noop = (): void => undefined;
const all = (over: Partial<Record<BarControlId, Partial<BarControl>>> = {}): BarControl[] => [
  { id: 'sound', label: 'Sound', icon: 'voice-on', offIcon: 'voice-off', pressed: true, onClick: noop, ...over.sound },
  { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: true, onClick: noop, ...over.captions },
  { id: 'pause', label: 'Pause', icon: 'pause', onClick: noop, ...over.pause },
  { id: 'back', label: 'Back', icon: 'back', onClick: noop, ...over.back },
];

describe('top bar', () => {
  it('is a header with the logo, the app name and the controls in order', () => {
    const t = topBar(document, { appName: 'Sample', controls: all() });
    expect(t.element.tagName).toBe('HEADER');
    expect(t.element.querySelector('.bones-brand svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(t.element.querySelector('.bones-brand-name')?.textContent).toBe('Sample');
    expect(t.element.querySelector('.bones-brand .bones-sr-only')?.textContent).toBe('Ghost Tuition');
    expect([...t.element.querySelectorAll('button')].map((b) => b.dataset['control'])).toEqual(['sound', 'captions', 'pause', 'back']);
  });

  it('P7: every control has a visible label, an accessible name and a tooltip', () => {
    const t = topBar(document, { appName: 'Sample', controls: all() });
    for (const b of operables(t.element)) {
      expect(accessibleName(b)).not.toBe('');
      expect(b.querySelector('.bones-btn-label')?.textContent).toBe(accessibleName(b));
      expect(b.getAttribute('title')).toBe(accessibleName(b));
    }
  });

  it('DOM order equals tab order, and the logo is not a tab stop', () => {
    const t = topBar(document, { appName: 'Sample', controls: all() });
    document.body.append(t.element);
    expect(tabbables(t.element).map((e) => e.dataset['control'])).toEqual(['sound', 'captions', 'pause', 'back']);
    t.element.remove();
  });

  it('a toggle shows its state with aria-pressed and a different icon, and a plain control has no aria-pressed', () => {
    const t = topBar(document, { appName: 'Sample', controls: all() });
    const voice = t.control('sound') as HTMLButtonElement;
    const on = voice.querySelector('svg')?.innerHTML;
    expect(voice.getAttribute('aria-pressed')).toBe('true');
    t.setPressed('sound', false);
    expect(voice.getAttribute('aria-pressed')).toBe('false');
    expect(voice.querySelector('svg')?.innerHTML).not.toBe(on);
    t.setPressed('sound', true);
    expect(voice.querySelector('svg')?.innerHTML).toBe(on);
    expect(t.control('pause')?.hasAttribute('aria-pressed')).toBe(false);
    const pause = t.control('pause')?.querySelector('svg')?.innerHTML;
    t.setPressed('pause', true);
    expect(t.control('pause')?.hasAttribute('aria-pressed')).toBe(false);
    expect(t.control('pause')?.querySelector('svg')?.innerHTML).toBe(pause);
  });

  it('a toggle that starts off draws the off icon', () => {
    const on = topBar(document, { appName: 'S', controls: all() }).control('captions')?.querySelector('svg')?.innerHTML;
    const off = topBar(document, { appName: 'S', controls: all({ captions: { pressed: false } }) }).control('captions');
    expect(off?.getAttribute('aria-pressed')).toBe('false');
    expect(off?.querySelector('svg')?.innerHTML).not.toBe(on);
  });

  it('controls that do not apply are left out, not hidden', () => {
    fc.assert(
      fc.property(fc.subarray(['sound', 'captions', 'pause', 'back'] as const), (ids) => {
        const t = topBar(document, { appName: 'Sample', controls: all().filter((c) => (ids as readonly BarControlId[]).includes(c.id)) });
        expect([...t.element.querySelectorAll('button')].map((b) => b.dataset['control'])).toEqual(ids);
        for (const b of t.element.querySelectorAll('button')) expect(b.hidden).toBe(false);
        for (const id of ['sound', 'captions', 'pause', 'back'] as const) expect(t.control(id) === undefined).toBe(!(ids as readonly BarControlId[]).includes(id));
      }),
    );
  });

  it('clicking a control runs its handler', () => {
    const onClick = vi.fn();
    const t = topBar(document, { appName: 'Sample', controls: all({ back: { onClick } }) });
    t.control('back')?.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

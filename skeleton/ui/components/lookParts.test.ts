// @vitest-environment jsdom
// screens-look task 5: the small generic parts of the Look bar screen. No App, camera, microphone or network.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { visibleWords } from '../../a11y/wordCount';
import { infoSheet } from './infoSheet';
import { topBar } from './topbar';
import { valueReadout } from './valueReadout';

describe('valueReadout', () => {
  it('shows exactly the number it is given, with a name in words, and nothing for null', () => {
    fc.assert(
      fc.property(fc.option(fc.integer({ min: 0, max: 99999 }), { nil: null }), (v) => {
        const r = valueReadout(document);
        r.set(v);
        expect(r.element.querySelector('.bones-value-number')?.textContent).toBe(v === null ? '' : String(v));
        expect(r.element.getAttribute('aria-label')).toBe(v === null ? 'No value' : `Board shows ${v}`);
        expect(r.element.getAttribute('role')).toBe('status');
        expect(r.element.getAttribute('aria-live')).toBe('off'); // the board announces its own changes
      }),
    );
  });
});

describe('infoSheet', () => {
  it('is a closed dialog with a title and sections, opens with focus inside, and Esc or Close returns focus to the opener', () => {
    document.body.innerHTML = '';
    const opener = document.createElement('button');
    document.body.append(opener);
    const extra = document.createElement('ul');
    extra.textContent = 'Key list';
    const s = infoSheet(document, { title: 'About', sections: [{ heading: 'Notes', body: ['A practice companion.'] }, { heading: 'Keyboard', body: [extra] }] });
    document.body.append(s.element);
    expect(s.element.tagName).toBe('DIALOG');
    expect(s.isOpen()).toBe(false);
    expect(visibleWords(document.body)).toBe(0); // a closed sheet shows no words
    expect(s.element.textContent).toContain('A practice companion.');
    expect(s.element.textContent).toContain('Key list');
    expect(s.element.getAttribute('aria-labelledby')).toBe(s.element.querySelector('h2')?.id);
    s.open(opener);
    expect(s.isOpen()).toBe(true);
    expect(s.element.contains(document.activeElement)).toBe(true);
    s.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(s.isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);
    s.open(opener);
    ([...s.element.querySelectorAll('button')].find((b) => b.textContent === 'Close') as HTMLButtonElement).click();
    expect(s.isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);
    s.destroy();
    expect(document.body.querySelector('dialog')).toBeNull();
  });
});

describe('topBar.setIconOnly', () => {
  it('keeps every name and tooltip, shows no label words, and applies to controls added later', () => {
    const bar = topBar(document, { appName: 'X', controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: () => undefined }] });
    document.body.replaceChildren(bar.element);
    bar.setIconOnly(true);
    bar.add([{ id: 'info', label: 'About this lesson', icon: 'info', onClick: () => undefined }, { id: 'sound', label: 'Sound', icon: 'voice-on', offIcon: 'voice-off', pressed: true, onClick: () => undefined }]);
    const buttons = [...bar.element.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((b) => b.dataset['control'])).toEqual(['sound', 'info', 'back']);
    for (const b of buttons) {
      expect(b.querySelector('.bones-btn-label')?.classList.contains('bones-sr-only')).toBe(true);
      expect(b.textContent?.trim().length).toBeGreaterThan(0); // still named
      expect(b.title.length).toBeGreaterThan(0);
    }
    expect(visibleWords(bar.element.querySelector('.bones-bar-controls') as Element)).toBe(0);
    expect(bar.element.classList.contains('bones-topbar--icons')).toBe(true);
    bar.setIconOnly(false);
    expect(bar.element.querySelector('.bones-btn-label.bones-sr-only')).toBeNull();
  });
});

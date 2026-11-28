// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { speechBubble } from './bubble';

const head = (): Element => {
  const e = document.createElement('span');
  e.className = 'sample-head';
  return e;
};

describe('speech bubble', () => {
  it('is a polite live region by default and shows the active prompt', () => {
    const b = speechBubble(document, { character: head(), coachName: 'Bones' });
    expect(b.element.getAttribute('aria-live')).toBe('polite');
    b.setText('Raise your right hand.');
    expect(b.text()).toBe('Raise your right hand.');
    b.setText('Now wave.');
    expect(b.text()).toBe('Now wave.');
    expect(b.element.textContent).toContain('Now wave.');
  });

  it('setLive switches between polite and off', () => {
    const b = speechBubble(document, { character: head(), coachName: 'Bones' });
    b.setLive('off');
    expect(b.element.getAttribute('aria-live')).toBe('off');
    b.setLive('polite');
    expect(b.element.getAttribute('aria-live')).toBe('polite');
  });

  it('puts the character in a hidden head and a tail beside the text, and names the coach for screen readers', () => {
    const b = speechBubble(document, { character: head(), coachName: 'Ghost' });
    const h = b.element.querySelector('.bones-bubble-head');
    expect(h?.getAttribute('aria-hidden')).toBe('true');
    expect(h?.querySelector('.sample-head')).not.toBeNull();
    expect(b.element.querySelector('.bones-bubble-tail')?.getAttribute('aria-hidden')).toBe('true');
    expect(b.element.querySelector('.bones-sr-only')?.textContent).toBe('Ghost says: ');
  });
});

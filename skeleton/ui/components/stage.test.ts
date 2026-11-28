// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { stage } from './stage';

describe('stage', () => {
  it('has header and main landmarks in order, and a view name', () => {
    const s = stage(document, { view: 'home' });
    expect([...s.root.children].map((c) => c.tagName)).toEqual(['HEADER', 'MAIN']);
    expect(s.root.dataset['view']).toBe('home');
    expect(s.footer).toBeNull();
  });

  it('adds a footer for lesson-type screens, after main', () => {
    const s = stage(document, { view: 'lesson', bottom: true, layout: 'panels' });
    expect([...s.root.children].map((c) => c.tagName)).toEqual(['HEADER', 'MAIN', 'FOOTER']);
    expect(s.footer).not.toBeNull();
    expect(s.main.classList.contains('bones-main--panels')).toBe(true);
  });

  it('a single-column stage does not get the panel grid class', () => {
    expect(stage(document, { view: 'x' }).main.classList.contains('bones-main--panels')).toBe(false);
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { panel } from './panel';

describe('panel', () => {
  it('renders its title as a heading and is labelled by it', () => {
    const p = panel(document, { title: 'You', titleId: 'you-title', tone: 'learner' });
    document.body.append(p.element);
    expect(p.heading.tagName).toBe('H2');
    expect(p.heading.textContent).toBe('You');
    expect(p.element.getAttribute('aria-labelledby')).toBe('you-title');
    expect(accessibleName(p.element)).toBe('You');
    expect(p.element.classList.contains('bones-panel--learner')).toBe(true);
    expect(p.element.contains(p.body)).toBe(true);
    p.element.remove();
  });

  it('only the learner tone gets the learner class, and the title text is always present', () => {
    const p = panel(document, { title: 'Bones shows you', titleId: 'demo-title' });
    expect(p.element.className).toBe('bones-panel');
    expect(p.heading.textContent).toBe('Bones shows you');
  });
});

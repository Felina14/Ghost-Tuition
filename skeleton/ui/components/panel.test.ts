// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { BADGES, statusBadge, type BadgeStatus } from './badge';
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

describe('status badge', () => {
  it('shows an icon and a text for each status, so colour only reinforces', () => {
    const expected: Record<BadgeStatus, string> = { done: 'Done', attention: 'Needs attention', waiting: 'Waiting' };
    for (const status of ['done', 'attention', 'waiting'] as const) {
      const b = statusBadge(document, status);
      expect(b.querySelector('svg'), status).not.toBeNull();
      expect(b.textContent, status).toBe(expected[status]);
      expect(accessibleName(b), status).toBe(expected[status]);
      expect(b.classList.contains(`bones-badge--${status}`)).toBe(true);
    }
  });

  it('uses a different icon for each status', () => {
    const icons = new Set(Object.values(BADGES).map((b) => b.icon));
    expect(icons.size).toBe(3);
    const drawn = (['done', 'attention', 'waiting'] as const).map((s) => statusBadge(document, s).querySelector('svg')?.innerHTML);
    expect(new Set(drawn).size).toBe(3);
  });
});

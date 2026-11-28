// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { DEFAULT_ICON, iconSvg } from '../icons';
import { AUTHOR_CARD_TITLE, appCard, authorCard } from './card';

const opts = { title: 'Sample lesson', description: 'A short one-line description.', audience: 'For anyone who wants to try', onStart: () => undefined };

describe('app card', () => {
  it('is one button whose name includes the title and the audience', () => {
    const c = appCard(document, { ...opts, icon: 'hands' });
    expect(c.tagName).toBe('BUTTON');
    expect(c.querySelectorAll('button, a')).toHaveLength(0);
    expect(accessibleName(c)).toContain('Sample lesson');
    expect(accessibleName(c)).toContain('For anyone who wants to try');
    expect(accessibleName(c)).toContain('A short one-line description.');
    expect(c.querySelector('.bones-card-icon svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows no audience line when audience is null or blank', () => {
    expect(appCard(document, { ...opts, audience: null }).querySelector('.bones-card-audience')).toBeNull();
    expect(appCard(document, { ...opts, audience: '  ' }).querySelector('.bones-card-audience')).toBeNull();
  });

  it('uses the default icon when none is given, and the chosen icon otherwise', () => {
    const none = appCard(document, opts).querySelector('svg')?.innerHTML;
    expect(none).toBe(iconSvg(document, DEFAULT_ICON).innerHTML);
    expect(appCard(document, { ...opts, icon: 'mic' }).querySelector('svg')?.innerHTML).toBe(iconSvg(document, 'mic').innerHTML);
  });

  it('calls onStart when activated', () => {
    const onStart = vi.fn();
    appCard(document, { ...opts, onStart }).click();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('puts text from the App in text nodes only, never as markup', () => {
    const c = appCard(document, { ...opts, title: '<img src=x onerror=alert(1)>' });
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('.bones-card-title')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('author card', () => {
  it('has the dashed-border class, a plus icon and one focusable button', () => {
    const onOpen = vi.fn();
    const c = authorCard(document, { onOpen });
    expect(c.classList.contains('bones-card--author')).toBe(true);
    expect(c.querySelector('svg')?.innerHTML).toBe(iconSvg(document, 'plus').innerHTML);
    expect(accessibleName(c)).toContain(AUTHOR_CARD_TITLE);
    c.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

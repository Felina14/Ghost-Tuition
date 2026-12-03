// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_ICON, ICON_IDS, UI_ICON_IDS, iconSvg, logoSvg, type AnyIconId, type IconId } from './icons';

describe('icons', () => {
  it('the App-selectable ids are shape names, and the default is one of them', () => {
    expect([...ICON_IDS]).toEqual(['counters', 'hands', 'pencil', 'dots', 'body', 'mic', 'star', 'spark']);
    expect(ICON_IDS).toContain(DEFAULT_ICON);
  });

  it('every id yields a decorative SVG that uses currentColor and has drawing', () => {
    for (const id of [...ICON_IDS, ...UI_ICON_IDS]) {
      const svg = iconSvg(document, id);
      expect(svg.namespaceURI, id).toBe('http://www.w3.org/2000/svg');
      expect(svg.getAttribute('aria-hidden'), id).toBe('true');
      expect(svg.getAttribute('stroke'), id).toBe('currentColor');
      expect(svg.getAttribute('viewBox'), id).toBe('0 0 24 24');
      expect(svg.children.length, id).toBeGreaterThan(0);
      expect(svg.outerHTML, id).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
    }
  });

  it('the App ids and the UI ids do not overlap', () => {
    for (const id of UI_ICON_IDS) expect((ICON_IDS as readonly string[]).includes(id), id).toBe(false);
  });

  it('an unknown id is a compile error, and at run time draws the default icon', () => {
    // @ts-expect-error 'banana' is not an IconId
    const bad: IconId = 'banana';
    const fallback = iconSvg(document, bad as AnyIconId);
    expect(fallback.innerHTML).toBe(iconSvg(document, DEFAULT_ICON).innerHTML);
    expect(iconSvg(document, '__proto__' as AnyIconId).innerHTML).toBe(iconSvg(document, DEFAULT_ICON).innerHTML);
  });

  it('the logo is decorative', () => {
    expect(logoSvg(document).getAttribute('aria-hidden')).toBe('true');
  });
});

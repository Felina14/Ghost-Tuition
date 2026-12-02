// @vitest-environment jsdom
// Felina's review after task 6, point (a): a mistake is said once, in the bubble; the column keeps its outline and label, and nothing under Bones repeats it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountLookScreen, type LookScreen } from '../../tests/fixtures/lookScreen';

let screens: LookScreen[] = [];
afterEach(() => {
  screens.forEach((s) => s.mounted.unmount());
  screens = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** Every text the screen shows at rest (not hidden, not in a closed dialog or tray, not for screen readers only). */
function shownText(root: Element): string {
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    let shown = true;
    for (let e: Element | null = n.parentElement; e; e = e.parentElement) {
      if (e.hasAttribute('hidden') || e.classList.contains('bones-sr-only') || (e.tagName === 'DIALOG' && !e.hasAttribute('open'))) shown = false;
    }
    if (shown && (n.textContent ?? '').trim() !== '') out.push((n.textContent ?? '').trim());
  }
  return out.join(' | ');
}

describe('a mistake is shown once (review point a)', () => {
  it('its hint is in the bubble and nowhere else on the screen, and the column is outlined with its label', () => {
    const t = mountLookScreen();
    screens.push(t);
    t.key('Escape');
    t.key('ArrowUp');
    (t.q<HTMLButtonElement>('.bones-look-check') as HTMLButtonElement).click(); // 1, but "Show 2"
    const text = shownText(t.container);
    const times = text.split('Make it 2').length - 1;
    expect(times, text).toBe(1);
    expect(t.bubble()).toContain('Make it 2');
    expect(t.boardName()).toContain('Check here: Column 0.');
  });
});

// @vitest-environment jsdom
// home-alive task 6.1 (P39; Req 12.2, 12.5, 12.6): what the Home says and shows at rest. It lives in the host `tests/` folder because it reads the real
// manifests, and the must-not-appear texts are written here as plain strings from Felina's brief.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_SUBLINE } from '../brand';
import { visibleWords, wordsIn } from '../skeleton/a11y/wordCount';
import { createMotionStore } from '../skeleton/ambient/motion';
import { LOOK_WORD_LIMIT } from '../skeleton/constants';
import { HOME_CONTROL_NAMES, HOME_SHOWN_WORDS, TRICK_LINES, TRICK_LINE_WORD_LIMIT } from '../skeleton/home/copy';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, FOOTER_LINE, renderHome, type HomeView } from '../skeleton/shell/home';

let view: HomeView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function hub(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const reg = discoverRegistry();
  view = renderHome(document, root, buildHomeModel(reg, () => false, HOME_SUBLINE), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, {
    motion: createMotionStore({ reduced: false }),
    frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined },
    storage: { getItem: () => '1', setItem: () => undefined },
  });
  return root;
}

/** Every piece of text a person can see on the screen: text nodes that are not in a closed dialog, not visually hidden, and not for screen readers only. The title's letters
 * are `aria-hidden` for screen readers but they are what is drawn, so they count here; `visibleWords` is also checked on its own below. */
function shownText(root: HTMLElement, exclude: string): string[] {
  const out: string[] = [];
  const walk = (e: Element): void => {
    if (e.matches('dialog:not([open]), template, script, style, .bones-sr-only, [hidden]') || (exclude !== '' && e.matches(exclude))) return;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent ?? '').trim()).filter((t) => t !== '');
    out.push(...own);
    for (const c of e.children) walk(c);
  };
  walk(root);
  return out;
}

describe('the Home at rest: only the allowed words (P39; Req 12.2, 12.6)', () => {
  it('shows only the title, the one line, the two door names and About, and nothing else, with the speech bubble empty and no "boo" or "Ding"', () => {
    const root = hub();
    const text = shownText(root, '.bones-hub-bubble').join('|');
    // The title is drawn letter by letter and the letters are the text, so join them back into the words they make.
    const words = [...root.querySelectorAll('.bones-hub-title')].map((t) => t.textContent);
    expect(words).toEqual(['Ghost Tuition']);
    // The product name in the top bar is clipped to nothing by `.bones-hub .bones-brand-name` (checked below), so it is not on the screen.
    const lines = shownText(root, '.bones-hub-bubble,.bones-hub-title,.bones-brand-name');
    expect(lines.sort()).toEqual([HOME_SUBLINE, 'About', 'Phantom Abacus', 'Photo Run'].sort());
    expect(text).not.toContain(HOME_SHOWN_WORDS.boo);
    expect(text).not.toContain(HOME_SHOWN_WORDS.ding);
    expect((root.querySelector('.bones-hub-bubble') as HTMLElement).textContent).toBe('');
    expect((root.querySelector('.bones-hub-bubble') as HTMLElement).dataset['empty']).toBe('true');
  });

  it('has at most 25 words outside the speech bubble: title (2), one line (7), the door names (3) and About (1), 13 in all', () => {
    const root = hub();
    const title = wordsIn(root.querySelector('.bones-hub-title')?.textContent ?? '');
    expect(title).toBe(2);
    // The product name in the top bar is clipped to nothing by the stylesheet, so the counter is told to leave it out.
    const counted = visibleWords(root, '.bones-hub-bubble,.bones-brand-name');
    expect(counted).toBeLessThanOrEqual(LOOK_WORD_LIMIT);
    expect(counted).toBe(13);
    const home = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8');
    expect(home).toMatch(/\.bones-hub \.bones-brand-name\s*\{[^}]*clip-path:\s*inset\(50%\)/);
  });

  it('has no paragraph on the screen, no card, no panel, no disclaimer class, and the disclaimer only in the closed About sheet', () => {
    const root = hub();
    expect([...root.querySelectorAll('p')].filter((p) => p.closest('dialog') === null)).toHaveLength(0);
    for (const e of root.querySelectorAll('*')) {
      const cls = typeof e.getAttribute('class') === 'string' ? (e.getAttribute('class') as string) : '';
      expect(cls, e.outerHTML.slice(0, 80)).not.toMatch(/\b[\w-]*(card|panel|disclaimer|notice|footer)[\w-]*\b/i);
    }
    expect(root.querySelector('footer')).toBeNull();
    // The one disclaimer line is in the sheet, which is closed.
    const sheet = root.querySelector('dialog') as HTMLElement;
    expect(sheet.textContent).toContain(FOOTER_LINE);
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(shownText(root, '').join(' ')).not.toContain(FOOTER_LINE);
    expect(shownText(root, '').join(' ')).not.toMatch(/not a replacement|practice companion/i);
    // Brief: "paragraphs, cards, disclaimers, grey panels", and the old "Make your own lesson" door.
    expect(root.textContent).not.toContain('Make your own lesson');
  });

  it('draws no grey panel: the Home stylesheets give no Hub, door, scene or bubble rule a panel, card or surface background', () => {
    const look = readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const home = readFileSync(join(import.meta.dirname, '../skeleton/ui/home.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...(look + home).matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: (m[1] as string).trim(), body: m[2] as string }));
    const hubRules = rules.filter((r) => /\.bones-hub|\.bones-door|\.bones-home|\.bones-hat|\.bones-run/.test(r.sel) && !/bones-btn-label/.test(r.sel));
    expect(hubRules.length).toBeGreaterThan(30);
    for (const r of hubRules) expect(r.body, r.sel).not.toMatch(/--bones-(surface|panel|bg-panel|card)\b|background(-color)?:\s*(gr[ae]y|#[0-9a-f]{3,8}\b)/i);
  });
});

describe('the Home strings live in one place (task 6.1)', () => {
  it('has the control names, the shown words and every trick line in `home/copy.ts`, and the controls use them', () => {
    const root = hub();
    expect(root.querySelector('button.bones-hub-bones')?.getAttribute('aria-label')).toBe(HOME_CONTROL_NAMES.bones);
    expect(root.querySelector('button.bones-home-bell-button')?.getAttribute('aria-label')).toBe(HOME_CONTROL_NAMES.bell);
    expect(root.querySelector('[data-control="ambience"]')?.getAttribute('aria-label') ?? root.querySelector('[data-control="ambience"]')?.textContent).toContain(HOME_CONTROL_NAMES.sound);
    expect(HOME_SHOWN_WORDS).toEqual({ boo: 'boo', ding: 'Ding' });
  });

  it('keeps every trick line short and non-empty, four tricks, three lines each', () => {
    expect(Object.keys(TRICK_LINES).sort()).toEqual(['collapse', 'hat', 'juggle', 'spin']);
    for (const lines of Object.values(TRICK_LINES)) {
      expect(lines).toHaveLength(3);
      for (const l of lines) {
        expect(wordsIn(l)).toBeGreaterThanOrEqual(1);
        expect(wordsIn(l), l).toBeLessThanOrEqual(TRICK_LINE_WORD_LIMIT);
      }
    }
  });

  it('puts none of the new strings inline in the Hub, Bones, bell or sound code', () => {
    const read = (f: string): string => readFileSync(join(import.meta.dirname, '../skeleton', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const f of ['home/bonesPlay.ts', 'home/pumpkinsBell.ts', 'home/homeSound.ts', 'home/ghostsPlay.ts', 'home/tricks.ts', 'shell/home.ts']) {
      const src = read(f);
      expect(src, f).not.toContain('Bones, activate for a trick');
      expect(src, f).not.toContain('Ring the bell');
      expect(src, f).not.toMatch(/label:\s*'Sound'/);
      expect(src, f).not.toMatch(/'(Whee|Oops|Watch me juggle|Good evening)/);
    }
  });
});

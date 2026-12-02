// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_AUDIENCE_MAX_CHARS, CARD_DESCRIPTION_MAX_CHARS, CARD_DESCRIPTION_MAX_LINES, CARD_NOTES_MAX } from '../skeleton/constants';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, PRACTICE_NOTICE, renderHome } from '../skeleton/shell/home';
import { lessonNoteRows } from '../skeleton/shell/notes';

// first-run-fixes tasks 1.7, 2.7 and 6.4: the home cards of the four real apps. Example-based, over the real lesson files and the registry the home page uses.


const appsDir = `${join(import.meta.dirname, '../apps')}/`;
const allFolders = readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(`${appsDir}${e.name}/lesson.json`)).map((e) => e.name).sort();
// Apps marked `hidden` in lesson.json are not on the hub (Ghost Writer and Air Braille are experimental).
const folders = allFolders.filter((id) => !(JSON.parse(readFileSync(`${appsDir}${id}/lesson.json`, 'utf8')) as { hidden?: boolean }).hidden);
const rawOf = (id: string): { title: string; description: string; audience?: string; lessonNotes?: string[]; requiresCitation?: boolean; items: Array<{ id: string; citation?: unknown }> } =>
  JSON.parse(readFileSync(`${appsDir}${id}/lesson.json`, 'utf8'));

function page(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  renderHome(document, root, buildHomeModel(discoverRegistry(), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
  return root;
}
/** The App cards, not the "Make your own lesson" card that shares the list. */
const cards = (): HTMLElement[] => [...page().querySelectorAll<HTMLElement>('.bones-app-list .bones-card:not(.bones-card--author)')];
const occurrences = (text: string): number => (text.match(/practice companion/gi) ?? []).length;

describe('home cards (first-run-fixes 1.11, 1.12)', () => {
  // Reproduction of first-run-fixes 1.11 (P-F17), a normal test since task 6.4: abacus had no card (it did not load), and Sign and Braille repeated the disclaimer.
  it('P-F17: every app has a card, and each card says "practice companion" exactly once', () => {
    const list = cards();
    expect(list.map((c) => c.dataset['app']).sort()).toEqual(folders);
    for (const c of list) expect(occurrences(c.textContent ?? ''), c.dataset['app']).toBe(1);
  });

  // Reproduction of first-run-fixes 1.12 (P-F18), a normal test since task 6.4: description and audience were too long, and abacus was not the first card.
  it('P-F18: audience and description fit the limits, one note shows on a card, and abacus is first', () => {
    for (const id of folders) {
      const m = rawOf(id);
      expect((m.audience ?? '').trim().length, `${id} audience`).toBeLessThanOrEqual(CARD_AUDIENCE_MAX_CHARS);
      expect(m.description.trim().length, `${id} description`).toBeLessThanOrEqual(CARD_DESCRIPTION_MAX_CHARS);
    }
    const list = cards();
    for (const c of list) expect(c.querySelectorAll('.bones-card-note').length, c.dataset['app']).toBeLessThanOrEqual(CARD_NOTES_MAX);
    expect(list[0]?.dataset['app']).toBe('abacus');
  });

  it('the disclaimer is on every card exactly once, as the first lesson note, and never in the description or the audience', () => {
    const list = cards();
    expect(list).toHaveLength(2);
    for (const c of list) {
      const id = c.dataset['app'] as string;
      const m = rawOf(id);
      expect(occurrences(c.textContent ?? ''), id).toBe(1);
      expect(occurrences(c.querySelector('.bones-card-line')?.textContent ?? ''), `${id} description`).toBe(0);
      expect(occurrences(c.querySelector('.bones-card-audience')?.textContent ?? ''), `${id} audience`).toBe(0);
      expect(c.querySelector('.bones-card-note')?.textContent, id).toBe(m.lessonNotes?.[0]);
    }
  });

  // Bones Sign is hidden from the hub (photo-run), so it has no card; its own first note keeps the wording for its info sheet and its direct route.
  it('Bones Sign\'s first lesson note says "Deaf teachers" and "single signs" in that one line, once', () => {
    const note = rawOf('sign').lessonNotes?.[0] ?? '';
    expect(note).toContain('Deaf teachers');
    expect(note).toMatch(/single signs/i);
    expect(occurrences(note)).toBe(1);
  });

  it('the home page keeps its one page-level notice, and Phantom Abacus is the first card and the hero action', () => {
    const root = page();
    const notices = [...root.querySelectorAll('.bones-notice')];
    expect(notices).toHaveLength(1);
    expect(notices[0]?.textContent).toBe(PRACTICE_NOTICE);
    expect((root.querySelector('.bones-app-list .bones-card') as HTMLElement).dataset['app']).toBe('abacus'); // the author card comes last
    expect(root.querySelector('.bones-hero-action')?.textContent).toContain('Phantom Abacus');
  });

  it('the full audience stays in the accessible name of the card, and the other lesson notes still show on the lesson screen', () => {
    const registry = discoverRegistry();
    for (const c of cards()) {
      const id = c.dataset['app'] as string;
      expect(c.getAttribute('aria-label'), id).toContain(rawOf(id).audience as string);
      const manifest = registry.apps.find((a) => a.id === id)?.manifest;
      expect(lessonNoteRows(manifest!).map((r) => r.text), id).toEqual(rawOf(id).lessonNotes ?? []);
    }
    // Braille and Sign have notes beyond the disclaimer: they are not on the card, but they are on the lesson screen.
    const sign = rawOf('sign');
    const braille = rawOf('braille');
    expect((sign.lessonNotes ?? []).length).toBeGreaterThan(CARD_NOTES_MAX);
    expect((braille.lessonNotes ?? []).length).toBeGreaterThan(CARD_NOTES_MAX);
  });
});

describe('the card CSS (first-run-fixes 2.18, 3.10)', () => {
  const css = readFileSync(join(import.meta.dirname, '../skeleton/ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(',').some((x) => x.trim() === selector)).map((m) => m[2]).join('\n');

  it('clamps the description to CARD_DESCRIPTION_MAX_LINES, keeps the audience on one line with an ellipsis, and clamps the note', () => {
    expect(rule('.bones-card-line')).toMatch(new RegExp(`-webkit-line-clamp:\\s*${CARD_DESCRIPTION_MAX_LINES}\\b`));
    expect(rule('.bones-card-line')).toMatch(/overflow:\s*hidden/);
    const audience = rule('.bones-card-audience');
    expect(audience).toMatch(/white-space:\s*nowrap/);
    expect(audience).toMatch(/text-overflow:\s*ellipsis/);
    expect(audience).toMatch(/overflow:\s*hidden/);
    expect(rule('.bones-card-note > span')).toMatch(/-webkit-line-clamp:\s*2\b/);
  });

  it('is compact and uses only spacing tokens for its padding and gap', () => {
    const card = rule('.bones-card');
    expect(card).toMatch(/align-items:\s*center/);
    expect(card).toMatch(/padding:\s*var\(--bones-space-3\)\s+var\(--bones-space-4\)/);
    expect(card).toMatch(/gap:\s*var\(--bones-space-\d\)/);
    expect(card).not.toMatch(/padding:[^;]*\d+px/);
    expect(rule('.bones-card-icon')).toMatch(/width:\s*40px/);
    expect(rule('.bones-card-icon')).toMatch(/height:\s*40px/);
  });

  it('keeps the 4 / 2 / 1 grid, the hit area, the focus ring and the lift', () => {
    expect(css).toMatch(/@media \(min-width: 600px\)\s*\{\s*\.bones-card-grid\s*\{\s*grid-template-columns:\s*repeat\(2,/);
    expect(css).toMatch(/@media \(min-width: 1100px\)\s*\{\s*\.bones-card-grid\s*\{\s*grid-template-columns:\s*repeat\(4,/);
    expect(rule('.bones-card-grid')).toMatch(/grid-template-columns:\s*1fr/);
    expect(rule('.bones-card:hover')).toMatch(/border-color/);
    expect(css).toMatch(/\.bones-card:focus-visible/);
    expect(css).toMatch(/\.bones-card:focus-visible\s*\{\s*transform: translateY\(-2px\)/); // the lift under allowed motion
    // The icon (40px) plus the padding of a card is above the 44px hit area, and a card is one button that fills its grid cell.
    expect(rule('.bones-card')).toMatch(/width:\s*100%/);
    expect(rule('.bones-card')).toMatch(/height:\s*100%/);
  });
});

describe('first-run-fixes preservation: Bones Sign wording (clauses 3.8, 3.9)', () => {
  it('still says practice companion, Deaf teachers and single signs, and every sign has a citation', () => {
    const sign = rawOf('sign');
    const words = [sign.description, ...(sign.lessonNotes ?? [])].join(' ');
    expect(words).toMatch(/practice companion/i);
    expect(words).toMatch(/Deaf teachers/);
    expect(words).toMatch(/single signs/i);
    expect(sign.requiresCitation).toBe(true);
    for (const item of sign.items) expect(item.citation, item.id).toBeDefined();
  });
});

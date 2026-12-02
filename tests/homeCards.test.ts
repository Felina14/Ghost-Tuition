// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_AUDIENCE_MAX_CHARS, CARD_DESCRIPTION_MAX_CHARS, CARD_DESCRIPTION_MAX_LINES } from '../skeleton/constants';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, PRACTICE_NOTICE, renderHome } from '../skeleton/shell/home';
import { lessonNoteRows } from '../skeleton/shell/notes';

// first-run-fixes tasks 1.7, 2.7 and 6.4: the home cards of the two real apps. Example-based, over the real lesson files and the registry the home page uses.


const appsDir = `${join(import.meta.dirname, '../apps')}/`;
const allFolders = readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(`${appsDir}${e.name}/lesson.json`)).map((e) => e.name).sort();
// Apps marked `hidden` in lesson.json are not on the hub (none today).
const folders = allFolders.filter((id) => !(JSON.parse(readFileSync(`${appsDir}${id}/lesson.json`, 'utf8')) as { hidden?: boolean }).hidden);
const rawOf = (id: string): { title: string; description: string; audience?: string; lessonNotes?: string[]; requiresCitation?: boolean; items: Array<{ id: string; citation?: unknown }> } =>
  JSON.parse(readFileSync(`${appsDir}${id}/lesson.json`, 'utf8'));

function page(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  renderHome(document, root, buildHomeModel(discoverRegistry(), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
  return root;
}
/** The App doors of the Hub (screens-look: two doors; the card notes and per-card disclaimers moved to the info sheet and the lesson screen). */
const cards = (): HTMLElement[] => [...page().querySelectorAll<HTMLElement>('a.bones-door')];
const occurrences = (text: string): number => (text.match(/practice companion/gi) ?? []).length;

describe('home doors (first-run-fixes 1.11, 1.12, as changed by screens-look)', () => {
  it('P-F17: every visible app has a door, and no door repeats the disclaimer (it is in the info sheet once)', () => {
    const list = cards();
    expect(list.map((c) => c.dataset['app']).sort()).toEqual(folders);
    for (const c of list) expect(occurrences(c.textContent ?? ''), c.dataset['app']).toBe(0);
    const root = page();
    expect(occurrences(root.querySelector('dialog.bones-sheet')?.textContent ?? '')).toBe(1);
  });

  it('P-F18: audience and description still fit the limits for the info sheet and the lesson, and abacus is the first door', () => {
    for (const id of folders) {
      const m = rawOf(id);
      expect((m.audience ?? '').trim().length, `${id} audience`).toBeLessThanOrEqual(CARD_AUDIENCE_MAX_CHARS);
      expect(m.description.trim().length, `${id} description`).toBeLessThanOrEqual(CARD_DESCRIPTION_MAX_CHARS);
    }
    expect(cards()[0]?.dataset['app']).toBe('abacus');
  });

  it('the disclaimer stays the first lesson note of each visible App, for its lesson screen, never in the description or the audience', () => {
    for (const id of folders) {
      const m = rawOf(id);
      expect(occurrences(m.lessonNotes?.[0] ?? ''), id).toBe(1);
      expect(occurrences(m.description), `${id} description`).toBe(0);
      expect(occurrences(m.audience ?? ''), `${id} audience`).toBe(0);
    }
  });

  it('the home page keeps its one page-level notice, in the info sheet, and Phantom Abacus is the first door, with no hero action', () => {
    const root = page();
    expect(root.querySelector('dialog.bones-sheet')?.textContent).toContain(PRACTICE_NOTICE);
    expect((root.querySelector('a.bones-door') as HTMLElement).dataset['app']).toBe('abacus');
    expect(root.querySelector('.bones-hero-action')).toBeNull();
  });

  it('every lesson note still shows on the lesson screen', () => {
    const registry = discoverRegistry();
    for (const c of cards()) {
      const id = c.dataset['app'] as string;
      const manifest = registry.apps.find((a) => a.id === id)?.manifest;
      expect(lessonNoteRows(manifest!).map((r) => r.text), id).toEqual(rawOf(id).lessonNotes ?? []);
    }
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

// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';

// first-run-fixes tasks 1.7 and 2.7: the home cards of the four real apps. Example-based, over the real lesson files and the registry the home page uses.

// Local copies of the limits until task 6.1 adds them to skeleton/constants.ts (then this file imports them and these lines go).
const CARD_AUDIENCE_MAX_CHARS = 40;
const CARD_DESCRIPTION_MAX_CHARS = 110;
const CARD_NOTES_MAX = 1;

const appsDir = `${join(import.meta.dirname, '../apps')}/`;
const folders = readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(`${appsDir}${e.name}/lesson.json`)).map((e) => e.name).sort();
const rawOf = (id: string): { title: string; description: string; audience?: string; lessonNotes?: string[]; requiresCitation?: boolean; items: Array<{ id: string; citation?: unknown }> } =>
  JSON.parse(readFileSync(`${appsDir}${id}/lesson.json`, 'utf8'));

function cards(): HTMLElement[] {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  renderHome(document, root, buildHomeModel(discoverRegistry(), () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
  return [...root.querySelectorAll<HTMLElement>('.bones-app-list .bones-card')];
}
const occurrences = (text: string): number => (text.match(/practice companion/gi) ?? []).length;

describe('home cards (first-run-fixes 1.11, 1.12)', () => {
  // repro of first-run-fixes 1.11 (P-F17, flipped by task 6.4): today abacus is missing (it does not load), and Sign and Braille repeat the disclaimer.
  it.fails('P-F17: every app has a card, and each card says "practice companion" exactly once', () => {
    const list = cards();
    expect(list.map((c) => c.dataset['app']).sort()).toEqual(folders);
    for (const c of list) expect(occurrences(c.textContent ?? ''), c.dataset['app']).toBe(1);
  });

  // repro of first-run-fixes 1.12 (P-F18, flipped by task 6.4): description and audience are too long today, and abacus is not the first card.
  it.fails('P-F18: audience and description fit the limits, one note shows on a card, and abacus is first', () => {
    for (const id of folders) {
      const m = rawOf(id);
      expect((m.audience ?? '').trim().length, `${id} audience`).toBeLessThanOrEqual(CARD_AUDIENCE_MAX_CHARS);
      expect(m.description.trim().length, `${id} description`).toBeLessThanOrEqual(CARD_DESCRIPTION_MAX_CHARS);
    }
    const list = cards();
    for (const c of list) expect(c.querySelectorAll('.bones-card-note').length, c.dataset['app']).toBeLessThanOrEqual(CARD_NOTES_MAX);
    expect(list[0]?.dataset['app']).toBe('abacus');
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

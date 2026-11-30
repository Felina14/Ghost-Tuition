// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../tests/fixtures/accessibleName';
import { printManifest } from '../manifest/print';
import type { LessonManifest } from '../types/lesson';
import { primaryButtons } from '../ui/components/button';
import { APPS_HEADING, buildHomeModel, HOME_TAGLINE, NO_APPS_MESSAGE, PRACTICE_NOTICE, renderHome } from './home';
import { buildRegistry, type Registry } from './registry';

function manifest(id: string, over: Partial<LessonManifest> = {}): LessonManifest {
  return {
    id, title: `Title ${id}`, description: `About ${id}`, order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full'],
    items: [{ id: 'i1', label: 'One', recording: 'recordings/i1.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...over,
  };
}
const registryOf = (...ms: LessonManifest[]): Registry =>
  buildRegistry(Object.fromEntries(ms.map((m) => [`/apps/${m.id}/lesson.json`, printManifest(m)])), { recordingPaths: new Set(ms.map((m) => `/apps/${m.id}/recordings/i1.json`)) });

function render(reg: Registry, nonCamera: (id: string) => boolean = () => false) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const onSelectApp = vi.fn();
  const onAuthorMode = vi.fn();
  renderHome(document, root, buildHomeModel(reg, nonCamera), { onSelectApp, onAuthorMode }, { reducedMotion: true });
  return { root, onSelectApp, onAuthorMode };
}

const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('home screen layout (visual-design 5.1)', () => {
  it('has one h1 with the tagline, focused, inside a hero with Bones waving', () => {
    const { root } = render(registryOf(manifest('a')));
    const h1s = root.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.textContent).toBe(HOME_TAGLINE);
    expect(HOME_TAGLINE).toBe('Free after-school lessons from a skeleton who never goes home.');
    expect(document.activeElement).toBe(h1s[0]);
    const hero = root.querySelector('.bones-hero') as HTMLElement;
    expect(hero.contains(h1s[0] as Node)).toBe(true);
    const bones = hero.querySelector('svg[data-character="bones"]');
    expect(bones?.getAttribute('aria-hidden')).toBe('true');
    expect(bones?.getAttribute('data-expression')).toBe('happy');
    expect(bones?.querySelector('[data-pose="wave"]')).not.toBeNull();
  });

  it('shows the sub-line under the tagline', () => {
    const line = 'A host-supplied line under the tagline.';
    const withLine = document.createElement('div');
    renderHome(document, withLine, { ...buildHomeModel(registryOf(manifest('a')), () => false, line) }, { onSelectApp: () => undefined, onAuthorMode: () => undefined });
    expect(withLine.querySelector('.bones-hero-subline')?.textContent).toBe(line);
    expect(withLine.querySelector('.bones-hero-title + .bones-hero-subline')).not.toBeNull();
    const { root } = render(registryOf(manifest('a')));
    expect(root.querySelector('.bones-hero-subline')).toBeNull();
  });

  it('sits in the Stage: a header with the brand, then main labelled by the tagline', () => {
    const { root } = render(registryOf(manifest('a')));
    const stage = root.querySelector('.bones-stage') as HTMLElement;
    expect([...stage.children].map((c) => c.tagName)).toEqual(['HEADER', 'MAIN']);
    expect(stage.querySelector('header .bones-brand-name')?.textContent).toBe('Ghost Tuition');
    expect(accessibleName(stage.querySelector('main') as HTMLElement)).toBe(HOME_TAGLINE);
  });

  it('shows the practice-companion notice', () => {
    const { root } = render(registryOf(manifest('a')));
    expect(root.querySelector('.bones-notice')?.textContent).toBe(PRACTICE_NOTICE);
    expect(PRACTICE_NOTICE).toMatch(/practice companion, not a replacement for human teachers/);
  });

  it('shows one card per App, in registry order, with icon, title, one line and audience', () => {
    const { root } = render(registryOf(manifest('b', { order: 2 }), manifest('a', { order: 1, icon: 'hands', audience: 'For families and volunteers' })));
    const cards = [...root.querySelectorAll('.bones-card-grid > li.bones-app-item > .bones-card')];
    expect(cards.map((c) => c.querySelector('.bones-card-title')?.textContent)).toEqual(['Title a', 'Title b']);
    const [a, b] = cards as [HTMLElement, HTMLElement];
    expect(a.querySelector('.bones-card-icon svg')).not.toBeNull();
    expect(a.querySelector('.bones-card-line')?.textContent).toBe('About a');
    expect(a.querySelector('.bones-card-audience')?.textContent).toBe('For families and volunteers');
    expect(b.querySelector('.bones-card-audience')).toBeNull();
    // The name says what the card does and who it is for; the one line is its description.
    expect(accessibleName(a)).toBe('Start Title a with the camera. For families and volunteers');
    const desc = document.getElementById(a.getAttribute('aria-describedby') as string);
    expect(desc?.textContent).toBe('About a');
  });

  it('each card is one button, and only the non-camera path adds a second, separate button', () => {
    const { root, onSelectApp } = render(registryOf(manifest('a')), () => true);
    const li = root.querySelector('li.bones-app-item') as HTMLElement;
    const card = li.querySelector('.bones-card') as HTMLButtonElement;
    expect(card.tagName).toBe('BUTTON');
    expect(card.querySelectorAll('button, a')).toHaveLength(0);
    card.click();
    (li.querySelector('.bones-card-alt') as HTMLButtonElement).click();
    expect(onSelectApp.mock.calls).toEqual([['a', true], ['a', false]]);
  });

  it('the "Make your own lesson" card follows the App cards and opens Author Mode', () => {
    const { root, onAuthorMode } = render(registryOf(manifest('a'), manifest('b', { order: 2 })));
    const items = [...root.querySelectorAll('.bones-card-grid > li')];
    expect(items.at(-1)?.classList.contains('bones-author-item')).toBe(true);
    const author = items.at(-1)?.querySelector('.bones-card--author') as HTMLButtonElement;
    expect(author.querySelector('.bones-card-title')?.textContent).toBe('Make your own lesson');
    author.click();
    expect(onAuthorMode).toHaveBeenCalledOnce();
  });

  it('with no Apps: the message, the notice and still the author card', () => {
    const { root } = render(registryOf());
    expect(root.textContent).toContain(NO_APPS_MESSAGE);
    expect(root.querySelectorAll('.bones-card')).toHaveLength(1);
    expect(root.querySelector('.bones-card--author')).not.toBeNull();
  });

  it('lists failed Apps with their errors in a panel of their own', () => {
    const reg = buildRegistry({ '/apps/ok/lesson.json': printManifest(manifest('ok')), '/apps/bad/lesson.json': '{ nope' }, { recordingPaths: new Set(['/apps/ok/recordings/i1.json']) });
    const { root } = render(reg);
    const problems = root.querySelector('section.bones-panel[aria-labelledby="bones-problems-title"]') as HTMLElement;
    expect(problems.querySelector('strong')?.textContent).toBe('bad');
    expect(problems.textContent).toContain('Malformed JSON');
    expect(root.querySelector('.bones-apps')?.contains(problems)).toBe(false);
  });

  it('every control has a name, the tab order is the cards then the author card, and there is no primary button', () => {
    const { root } = render(registryOf(manifest('a'), manifest('b', { order: 2 })), () => true);
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML).not.toBe('');
    expect(tabbables(root).map((e) => e.getAttribute('aria-label') ?? e.querySelector('.bones-card-title')?.textContent)).toEqual([
      'Start Title a with the camera', 'Practise Title a without the camera', 'Start Title b with the camera', 'Practise Title b without the camera', 'Make your own lesson',
    ]);
    expect(primaryButtons(root)).toHaveLength(0);
    expect(root.querySelector('h2')?.textContent).toBe(APPS_HEADING);
  });

  it('the card grid is 1 column, then 2 at 600px, then 4 at 1100px', () => {
    expect(css).toMatch(/\.bones-card-grid\s*\{[^}]*grid-template-columns:\s*1fr;/);
    expect(css).toMatch(/@media \(min-width: 600px\)\s*\{\s*\.bones-card-grid\s*\{\s*grid-template-columns:\s*repeat\(2,/);
    expect(css).toMatch(/@media \(min-width: 1100px\)\s*\{\s*\.bones-card-grid\s*\{\s*grid-template-columns:\s*repeat\(4,/);
  });

  it('the hero wraps on narrow screens and long titles break instead of overflowing', () => {
    expect(css).toMatch(/\.bones-hero\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.bones-hero-title\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.bones-card-title\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('P9: the home screen and the UI sources name no App', () => {
    const files = [join(import.meta.dirname, 'home.ts'), join(import.meta.dirname, '../ui/components/card.ts'), join(import.meta.dirname, '../ui/icons.ts')];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/Phantom Abacus|Bones Sign|Ghost Writer|Air Braille|'abacus'|'sign'|'ghostwriter'|'braille'/);
    }
    const { root } = render(registryOf(manifest('a')));
    expect(root.textContent).not.toMatch(/Phantom Abacus|Bones Sign|Ghost Writer|Air Braille/);
  });
});

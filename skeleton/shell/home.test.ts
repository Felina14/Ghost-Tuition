// @vitest-environment jsdom
// The Home screen with generic fixture Apps (screens-look Req 3; replaces the visual-design 5.1 card Hub). No App is imported.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../tests/fixtures/accessibleName';
import { LOOK_HOME_TEACHER_PX } from '../constants';
import { printManifest } from '../manifest/print';
import type { LessonManifest } from '../types/lesson';
import { primaryButtons } from '../ui/components/button';
import { ABOUT_LABEL, APPS_HEADING, buildHomeModel, NO_APPS_MESSAGE, PRACTICE_NOTICE, renderHome } from './home';
import { buildRegistry, type Registry } from './registry';
import { PRODUCT_NAME } from '../ui/components/topbar';

function manifest(id: string, over: Partial<LessonManifest> = {}): LessonManifest {
  return {
    id, title: `Title ${id}`, description: `About ${id}`, order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full'],
    items: [{ id: 'i1', label: 'One', recording: 'recordings/i1.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...over,
  };
}
const registryOf = (...ms: LessonManifest[]): Registry =>
  buildRegistry(Object.fromEntries(ms.map((m) => [`/apps/${m.id}/lesson.json`, printManifest(m)])), { recordingPaths: new Set(ms.map((m) => `/apps/${m.id}/recordings/i1.json`)) });

function render(reg: Registry, nonCamera: (id: string) => boolean = () => false, subline?: string) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const onSelectApp = vi.fn();
  const onAuthorMode = vi.fn();
  renderHome(document, root, buildHomeModel(reg, nonCamera, subline), { onSelectApp, onAuthorMode }, { reducedMotion: true });
  return { root, onSelectApp, onAuthorMode };
}

describe('the Home screen (screens-look Req 3)', () => {
  it('has one h1, the product name, focused, and Bones waving beside the doors', () => {
    const { root } = render(registryOf(manifest('a')));
    const h1s = root.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.textContent).toBe(PRODUCT_NAME);
    expect(document.activeElement).toBe(h1s[0]);
    const bones = root.querySelector('.bones-hub-teacher svg[data-character="bones"]');
    expect(bones?.getAttribute('aria-hidden')).toBe('true');
    expect(bones?.querySelector('[data-pose="wave"]')).not.toBeNull();
    expect(Number((root.querySelector('.bones-hub-teacher') as HTMLElement).style.height.replace('px', ''))).toBe(LOOK_HOME_TEACHER_PX);
  });

  it('shows the host\'s one line under the title, as a line and not a paragraph', () => {
    const { root } = render(registryOf(manifest('a')), () => false, 'A host-supplied line.');
    const line = root.querySelector('.bones-hub-line') as HTMLElement;
    expect(line.textContent).toBe('A host-supplied line.');
    expect(line.tagName).toBe('DIV');
    expect([...root.querySelectorAll('.bones-hub p')].filter((p) => p.closest('dialog') === null)).toEqual([]); // the info sheet may have paragraphs
  });

  it('is a header with the brand, then main labelled by the title', () => {
    const { root } = render(registryOf(manifest('a')));
    const hub = root.querySelector('.bones-hub') as HTMLElement;
    expect(hub.querySelector('header .bones-brand-name')?.textContent).toBe(PRODUCT_NAME);
    expect(accessibleName(hub.querySelector('main') as HTMLElement)).toBe(PRODUCT_NAME);
  });

  it('keeps the practice-companion notice in the info sheet the About button opens, not on the screen', () => {
    const { root } = render(registryOf(manifest('a')));
    const sheet = root.querySelector('dialog.bones-sheet') as HTMLDialogElement;
    expect(sheet.textContent).toContain(PRACTICE_NOTICE);
    const about = [...root.querySelectorAll('button')].find((b) => b.textContent === ABOUT_LABEL) as HTMLButtonElement;
    about.click();
    expect(sheet.hasAttribute('open')).toBe(true);
  });

  it('shows one door per App, in registry order: a link to its route with its picture and its title', () => {
    const { root, onSelectApp } = render(registryOf(manifest('b', { order: 2, doorArt: 'road' }), manifest('a', { order: 1, icon: 'hands' })));
    const doors = [...root.querySelectorAll<HTMLAnchorElement>('a.bones-door')];
    expect(doors.map((d) => d.textContent)).toEqual(['Title a', 'Title b']);
    expect(doors.map((d) => d.getAttribute('href'))).toEqual(['#/a', '#/b']);
    expect(doors[0]?.querySelector('.bones-door-art--icon')).not.toBeNull();
    expect(doors[1]?.querySelector('.bones-door-art--road')).not.toBeNull();
    for (const d of doors) expect(d.querySelectorAll('button, a')).toHaveLength(0); // one control per door
    doors[1]?.click();
    expect(onSelectApp.mock.calls).toEqual([['b', true]]);
  });

  it('with no Apps: the message in the line, no door, and no "Make your own lesson"', () => {
    const { root } = render(registryOf());
    expect(root.querySelector('.bones-hub-line')?.textContent).toBe(NO_APPS_MESSAGE);
    expect(root.querySelectorAll('a.bones-door')).toHaveLength(0);
    expect(root.textContent).not.toContain('Make your own lesson');
  });

  it('lists failed Apps with their errors only in the info sheet (a development build), never on the screen', () => {
    const reg = buildRegistry({ '/apps/ok/lesson.json': printManifest(manifest('ok')), '/apps/bad/lesson.json': '{ nope' }, { recordingPaths: new Set(['/apps/ok/recordings/i1.json']) });
    const { root } = render(reg);
    const sheet = root.querySelector('dialog.bones-sheet') as HTMLElement;
    expect(sheet.querySelector('.bones-problem-list strong')?.textContent).toBe('bad');
    expect(sheet.textContent).toContain('Malformed JSON');
    expect(root.querySelector('.bones-hub-main')?.textContent).not.toContain('Malformed');
  });

  it('every control has a name, the tab order is Bones, the doors, the bell, the sound toggle, then About, and there is no primary button', () => {
    const { root } = render(registryOf(manifest('a'), manifest('b', { order: 2 })), () => true);
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML).not.toBe('');
    expect(tabbables(root).filter((e) => e.closest('dialog') === null).map((e) => accessibleName(e))).toEqual(['Bones, activate for a trick', 'Title a', 'Title b', 'Ring the bell', 'Sound', ABOUT_LABEL]);
    expect(primaryButtons(root)).toHaveLength(0);
    expect(root.querySelector('h2')?.textContent).toBe(APPS_HEADING);
    expect(root.querySelector('h2')?.classList.contains('bones-sr-only')).toBe(true);
  });

  it('the Home screen and the UI sources name no App', () => {
    const files = [join(import.meta.dirname, 'home.ts'), join(import.meta.dirname, '../ui/components/doorArt.ts'), join(import.meta.dirname, '../stage/hubLayout.ts'), join(import.meta.dirname, '../ui/icons.ts')];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/Phantom Abacus|Photo Run|Bones Sign|Ghost Writer|Air Braille|'abacus'|'run'|'sign'|'ghostwriter'|'braille'/);
    }
    const { root } = render(registryOf(manifest('a')));
    expect(root.textContent).not.toMatch(/Phantom Abacus|Bones Sign|Ghost Writer|Air Braille/);
  });
});

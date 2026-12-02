// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { accessibleName, operables } from '../../tests/fixtures/accessibleName';
import { printManifest } from '../manifest/print';
import type { LessonManifest } from '../types/lesson';
import { discoverRegistry } from './discovery';
import { buildHomeModel, FOOTER_LINE, renderHome } from './home';
import { buildRegistry, knownRouteIds, type Registry } from './registry';
import { parseRoute } from './router';

function render(reg: Registry): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  renderHome(document, root, buildHomeModel(reg, () => false), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
  return root;
}
const doors = (root: HTMLElement): string[] => [...root.querySelectorAll<HTMLElement>('[data-app]')].map((d) => d.dataset['app'] as string);

describe('the Hub with the real manifests (P2)', () => {
  const reg = discoverRegistry();
  const root = render(reg);

  it('has Phantom Abacus, then Photo Run, and nothing else: no "Make your own lesson" (screens-look Req 3.7)', () => {
    expect(doors(root)).toEqual(['abacus', 'run']);
    const titles = [...root.querySelectorAll('.bones-hub-doors > li .bones-door-title')].map((t) => t.textContent);
    expect(titles).toEqual(['Phantom Abacus', 'Photo Run']);
    expect(root.textContent).not.toContain('Make your own lesson');
  });

  it('has no door for Bones Sign, Ghost Writer or Air Braille, yet their direct routes still resolve', () => {
    for (const id of ['sign', 'ghostwriter', 'braille']) {
      expect(root.querySelector(`[data-app="${id}"]`)).toBeNull();
      expect(knownRouteIds(reg).has(id), id).toBe(true);
      expect(parseRoute(`#/${id}`, knownRouteIds(reg))).toEqual({ kind: 'app', id });
    }
    expect(parseRoute('#/run', knownRouteIds(reg))).toEqual({ kind: 'app', id: 'run' });
  });

  it('makes every door one focusable control with an accessible name', () => {
    const cards = [...root.querySelectorAll<HTMLElement>('a.bones-door')];
    expect(cards).toHaveLength(2);
    for (const c of cards) {
      expect(c.tagName).toBe('A');
      expect(c.tabIndex).toBe(0);
      expect(accessibleName(c)).not.toBe('');
      expect(c.querySelectorAll('button, a')).toHaveLength(0);
    }
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML).not.toBe('');
  });

  it('has the disclaimer exactly once, in the info sheet (screens-look Req 3.14), not on the screen', () => {
    expect(FOOTER_LINE).toBe('Ghost Tuition is a practice companion, not a replacement for teachers.');
    expect(root.textContent?.split(FOOTER_LINE).length).toBe(2);
    expect(root.querySelector('dialog.bones-sheet')?.textContent).toContain(FOOTER_LINE);
    expect(root.querySelector('footer')).toBeNull();
  });

  it('has no camera control, video or load error, and the night scene behind', () => {
    expect(root.querySelector('video')).toBeNull();
    expect(root.querySelector('[role="switch"]')).toBeNull();
    expect(root.querySelector('.bones-calibration, .bones-checklist')).toBeNull();
    expect(root.textContent).not.toContain('could not be loaded');
    // home-alive: the scene is five layers in one decorative root (was one svg.bones-scene).
    expect(root.querySelector('.bones-home-scene')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('load errors stay off the Hub (Req 1.8)', () => {
  it('goes to the diagnostic log, and only a development build lists them, in the closed info sheet', () => {
    const bad = buildRegistry({ '/apps/bad/lesson.json': '{ nope' }, { recordingPaths: new Set() });
    const lines: string[] = [];
    const prev = (globalThis as { console: Console }).console.warn;
    console.warn = (l: string): void => void lines.push(String(l));
    try {
      const r = render(bad);
      expect(lines.some((l) => l.includes('"bad"'))).toBe(true);
      // Tests run as a development build: the list is there, inside the info sheet, which is closed.
      const sheet = r.querySelector('dialog.bones-sheet') as HTMLDialogElement;
      expect(sheet.hasAttribute('open')).toBe(false);
      expect(sheet.querySelector('.bones-problem-list')?.textContent).toContain('bad');
      expect(r.querySelector('.bones-hub-main')?.textContent).not.toContain('bad');
    } finally {
      console.warn = prev;
    }
  });
});

describe('doors follow the manifests (P3)', () => {
  const spec = fc.record({ order: fc.integer({ min: -5, max: 5 }), featured: fc.boolean(), hidden: fc.boolean() });
  const specs = fc.array(spec, { minLength: 0, maxLength: 7 });

  function manifestOf(id: string, s: { order: number; featured: boolean; hidden: boolean }): LessonManifest {
    return {
      id, title: `T ${id}`, description: `D ${id}`, order: s.order, landmarkers: [], inputs: ['touch'], supportLevels: ['full'],
      ...(s.featured ? { featured: true } : {}), ...(s.hidden ? { hidden: true } : {}),
      items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }],
    };
  }

  it('shows exactly the non-hidden Apps, the featured one first, then by (order, id)', () => {
    fc.assert(
      fc.property(specs, (list) => {
        const entries = list.map((s, i) => ({ id: `app${i}`, ...s }));
        const reg = buildRegistry(Object.fromEntries(entries.map((e) => [`/apps/${e.id}/lesson.json`, printManifest(manifestOf(e.id, e))])), { recordingPaths: new Set() });
        expect(reg.failures).toEqual([]);
        // Independent reference.
        const byKey = [...entries].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
        const lead = byKey.find((e) => e.featured);
        const ordered = lead ? [lead, ...byKey.filter((e) => e !== lead)] : byKey;
        const want = ordered.filter((e) => !e.hidden).map((e) => e.id);
        const root = render(reg);
        expect(doors(root)).toEqual(want);
        for (const e of entries.filter((x) => x.hidden)) {
          expect(root.querySelector(`[data-app="${e.id}"]`)).toBeNull();
          expect(parseRoute(`#/${e.id}`, knownRouteIds(reg))).toEqual({ kind: 'app', id: e.id });
        }
        expect(root.querySelectorAll('.bones-card--author')).toHaveLength(0); // no "Make your own lesson" door (screens-look)
      }),
    );
  });
});

describe('the hero names only the visible Apps, and no hidden App shows anywhere on the Hub (Req 1.10, 1.11, 9.11)', () => {
  const reg = discoverRegistry();
  const hidden = reg.apps.filter((a) => a.manifest.hidden === true);
  const sentence = 'Bones shows you. You try. The help fades.';

  it('reads the hidden Apps from the real manifests', () => {
    expect(hidden.length).toBeGreaterThanOrEqual(3);
    for (const id of ['sign', 'ghostwriter', 'braille']) expect(hidden.some((a) => a.id === id), id).toBe(true);
  });

  it('puts the one line under the title and says nothing about sign, writing or Braille', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    renderHome(document, root, buildHomeModel(reg, () => false, sentence), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
    const line = root.querySelector('.bones-hub-line');
    expect(line?.textContent).toBe(sentence);
    expect(root.querySelector('.bones-hub')?.textContent).not.toMatch(/\b(sign|writing|braille)\b/i);
  });

  it('has no title, id, icon, door or status line of a hidden App in the text or in any attribute', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    renderHome(document, root, buildHomeModel(reg, () => false, sentence), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true, status: 'That door is locked. Pick another one.' });
    const everything = [root.textContent ?? '', ...[...root.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.value))].join('\n');
    for (const a of hidden) {
      expect(everything, `title of ${a.id}`).not.toContain(a.title);
      expect(everything, `id of ${a.id}`).not.toMatch(new RegExp(`\\b${a.id}\\b`, 'i'));
      expect(root.querySelector(`[data-app="${a.id}"]`), `door of ${a.id}`).toBeNull();
      if (a.manifest.icon !== undefined) expect(root.querySelector(`.bones-card[data-app="${a.id}"] svg`), `icon of ${a.id}`).toBeNull();
    }
  });
});

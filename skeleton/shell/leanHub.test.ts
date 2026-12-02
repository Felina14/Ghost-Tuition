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

  it('has Phantom Abacus, then Photo Run, then "Make your own lesson", and nothing else', () => {
    expect(doors(root)).toEqual(['abacus', 'run']);
    const titles = [...root.querySelectorAll('.bones-card-grid > li .bones-card-title')].map((t) => t.textContent);
    expect(titles).toEqual(['Phantom Abacus', 'Photo Run', 'Make your own lesson']);
    expect(root.querySelector('.bones-card-grid > li:last-child .bones-card--author')).not.toBeNull();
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
    const cards = [...root.querySelectorAll<HTMLElement>('.bones-card')];
    expect(cards).toHaveLength(3);
    for (const c of cards) {
      expect(c.tagName).toBe('BUTTON');
      expect(c.tabIndex).toBe(0);
      expect(accessibleName(c)).not.toBe('');
      expect(c.querySelectorAll('button, a')).toHaveLength(0);
    }
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML).not.toBe('');
    expect(root.querySelectorAll('.bones-card-grid button')).toHaveLength(3);
  });

  it('shows the footer line exactly once', () => {
    expect(FOOTER_LINE).toBe('Ghost Tuition is a practice companion, not a replacement for teachers.');
    expect(root.textContent?.split(FOOTER_LINE).length).toBe(2);
    expect(root.querySelector('footer')?.textContent).toBe(FOOTER_LINE);
  });

  it('has no camera control, video or load error, and the night scene behind', () => {
    expect(root.querySelector('video')).toBeNull();
    expect(root.querySelector('[role="switch"]')).toBeNull();
    expect(root.querySelector('.bones-calibration, .bones-checklist')).toBeNull();
    expect(root.textContent).not.toContain('could not be loaded');
    expect(root.querySelector('svg.bones-scene')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('load errors stay off the Hub (Req 1.8)', () => {
  it('goes to the diagnostic log, and only a development build lists them, collapsed', () => {
    const bad = buildRegistry({ '/apps/bad/lesson.json': '{ nope' }, { recordingPaths: new Set() });
    const lines: string[] = [];
    const prev = (globalThis as { console: Console }).console.warn;
    console.warn = (l: string): void => void lines.push(String(l));
    try {
      const r = render(bad);
      expect(lines.some((l) => l.includes('"bad"'))).toBe(true);
      // Tests run as a development build: the list is there, inside a closed <details>.
      const details = r.querySelector('details.bones-dev-details') as HTMLDetailsElement;
      expect(details.open).toBe(false);
      expect(r.querySelector('.bones-apps')?.contains(details)).toBe(false);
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
        expect(root.querySelectorAll('.bones-card--author')).toHaveLength(1);
      }),
    );
  });
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../tests/fixtures/accessibleName';
import { printManifest } from '../manifest/print';
import type { LessonManifest } from '../types/lesson';
import { primaryButtons } from '../ui/components/button';
import { buildHomeModel, renderHome } from './home';
import { buildRegistry, type Registry } from './registry';

// A28 and A29: the featured App and the hero action (Req 22). Generic fixture manifests with made-up ids; no real App.

interface Spec {
  readonly id: string;
  readonly order: number;
  readonly featured: boolean | undefined;
  readonly title: string;
  readonly camera: boolean;
}

const manifestOf = (s: Spec): LessonManifest => ({
  id: s.id,
  title: s.title,
  description: `About ${s.id}`,
  order: s.order,
  ...(s.featured !== undefined ? { featured: s.featured } : {}),
  landmarkers: s.camera ? ['pose'] : [],
  ...(s.camera ? { normalisation: 'body' as const } : { inputs: ['touch' as const] }),
  supportLevels: ['s'],
  items: [{ id: 'i1', label: 'One', ...(s.camera ? { recording: 'recordings/i1.json' } : {}), pass: { consecutiveCorrect: 1 } }],
  levels: [{ id: 'L1', items: ['i1'] }],
});
const pathOf = (id: string): string => `/apps/${id}/lesson.json`;
const recordingsFor = (specs: readonly Spec[]): Set<string> => new Set(specs.filter((s) => s.camera).map((s) => `/apps/${s.id}/recordings/i1.json`));

/** Texts keyed by path, inserted in the order given (so a shuffle changes the key order). */
function texts(specs: readonly Spec[], broken: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of specs) out[pathOf(s.id)] = printManifest(manifestOf(s));
  for (const id of broken) out[pathOf(id)] = JSON.stringify({ ...JSON.parse(printManifest(manifestOf({ id, order: 0, featured: undefined, title: 'T', camera: false }))), featured: 'yes' });
  return out;
}
const registryOf = (specs: readonly Spec[], broken: readonly string[] = []): Registry => buildRegistry(texts(specs, broken), { recordingPaths: recordingsFor(specs) });

const arbTitle = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,11}$/);
const arbSpecs: fc.Arbitrary<Spec[]> = fc
  .uniqueArray(fc.stringMatching(/^[a-z][a-z0-9]{0,5}$/), { minLength: 0, maxLength: 8 })
  .chain((ids) =>
    fc.tuple(...ids.map((id) => fc.record({ id: fc.constant(id), order: fc.integer({ min: 0, max: 4 }), featured: fc.constantFrom(true, false, undefined, undefined), title: arbTitle, camera: fc.boolean() }))),
  ) as fc.Arbitrary<Spec[]>;

// ---- A28: the order -----------------------------------------------------------------------------------------------

/** The hand-written reference: valid Apps by (order, id); the first featured one leads; the others keep their place. */
function reference(specs: readonly Spec[]): { apps: string[]; featuredId: string | undefined; extra: string[] } {
  const sorted = [...specs].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const featured = sorted.filter((s) => s.featured === true);
  const lead = featured[0];
  return { apps: lead ? [lead.id, ...sorted.filter((s) => s !== lead).map((s) => s.id)] : sorted.map((s) => s.id), featuredId: lead?.id, extra: featured.slice(1).map((s) => s.id) };
}

describe('A28: featured order (Req 22.2, 22.7, 20.19)', () => {
  it('lists the featured App first and the rest by (order, id), as the reference says', () => {
    fc.assert(
      fc.property(arbSpecs, (specs) => {
        const reg = registryOf(specs);
        const ref = reference(specs);
        expect(reg.apps.map((a) => a.id)).toEqual(ref.apps);
        expect(reg.featuredId).toBe(ref.featuredId);
        expect(reg.failures).toEqual([]);
      }),
    );
  });

  it('does not depend on the order the manifests are supplied in', () => {
    fc.assert(
      fc.property(arbSpecs, fc.integer({ min: 0, max: 1000 }), (specs, seed) => {
        const shuffled = [...specs].sort((a, b) => ((a.id.charCodeAt(0) * 31 + seed) % 7) - ((b.id.charCodeAt(0) * 31 + seed) % 7));
        const a = registryOf(specs);
        const b = registryOf(shuffled);
        expect(b).toEqual(a);
        expect(registryOf([...specs].reverse())).toEqual(a);
      }),
    );
  });

  it('chooses the first by (order, id) when several are featured, orders the others normally and names them in a diagnostic', () => {
    fc.assert(
      fc.property(arbSpecs, (specs) => {
        const reg = registryOf(specs);
        const ref = reference(specs);
        if (ref.extra.length === 0) {
          expect(reg.diagnostics).toBeUndefined();
          return;
        }
        expect(reg.diagnostics).toHaveLength(1);
        const note = reg.diagnostics?.[0] ?? '';
        for (const id of [ref.featuredId as string, ...ref.extra]) expect(note).toContain(`"${id}"`);
        // The extra featured Apps sit in their normal place, not at the front.
        const plain = [...specs].filter((s) => s.id !== ref.featuredId).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((s) => s.id);
        expect(reg.apps.slice(1).map((a) => a.id)).toEqual(plain);
      }),
    );
  });

  it('has no featuredId and keeps the plain order when no App is featured', () => {
    const specs: Spec[] = [{ id: 'b', order: 2, featured: false, title: 'B', camera: false }, { id: 'a', order: 2, featured: undefined, title: 'A', camera: false }, { id: 'z', order: 1, featured: false, title: 'Z', camera: false }];
    const reg = registryOf(specs);
    expect(reg.apps.map((a) => a.id)).toEqual(['z', 'a', 'b']);
    expect('featuredId' in reg).toBe(false);
    expect('diagnostics' in reg).toBe(false);
  });

  it('never makes a featured App that failed to load the Featured_App, and lists it as a failure', () => {
    fc.assert(
      fc.property(arbSpecs, fc.uniqueArray(fc.stringMatching(/^[A-Z][a-z0-9]{0,5}$/), { minLength: 1, maxLength: 3 }), (specs, broken) => {
        const reg = registryOf(specs, broken);
        for (const id of broken) {
          expect(reg.featuredId).not.toBe(id);
          expect(reg.apps.map((a) => a.id)).not.toContain(id);
          expect(reg.failures.map((f) => f.appId)).toContain(id);
          expect(reg.failures.find((f) => f.appId === id)?.errors.map((e) => e.path)).toContain('featured');
        }
        expect(reg.featuredId).toBe(reference(specs).featuredId);
      }),
    );
  });

  it('does not feature the loser of a duplicate id', () => {
    const a: Spec = { id: 'dup', order: 1, featured: true, title: 'A', camera: false };
    const reg = buildRegistry(
      { '/apps/one/lesson.json': printManifest(manifestOf(a)), '/apps/two/lesson.json': printManifest({ ...manifestOf(a), order: 2 }), '/apps/three/lesson.json': printManifest(manifestOf({ ...a, id: 'other', featured: false })) },
      { recordingPaths: new Set() },
    );
    expect(reg.apps.map((x) => x.path)).toEqual(['/apps/one/lesson.json', '/apps/three/lesson.json']);
    expect(reg.featuredId).toBe('dup');
    expect(reg.diagnostics).toBeUndefined();
  });
});

// ---- A29: the hero action -------------------------------------------------------------------------------------------

const strip = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8'));
const base = strip(readFileSync(join(import.meta.dirname, '../avatar/base.css'), 'utf8'));

function render(reg: Registry) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const onSelectApp = vi.fn();
  const onAuthorMode = vi.fn();
  renderHome(document, root, buildHomeModel(reg, () => false), { onSelectApp, onAuthorMode }, { reducedMotion: true });
  return { root, onSelectApp, onAuthorMode };
}

describe('A29: hero action (Req 22.3 to 22.7, 22.9, 20.19)', () => {
  it('shows exactly one primary button, in the hero, "Start <title>", and calls nothing before it is pressed', () => {
    fc.assert(
      fc.property(arbSpecs.filter((s) => s.some((x) => x.featured === true)), (specs) => {
        const reg = registryOf(specs);
        const lead = specs.filter((s) => s.featured === true).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))[0] as Spec;
        const { root, onSelectApp, onAuthorMode } = render(reg);
        const buttons = primaryButtons(root);
        expect(buttons).toHaveLength(1);
        const hero = buttons[0] as HTMLButtonElement;
        expect(root.querySelector('.bones-hero')?.contains(hero)).toBe(true);
        expect(hero.textContent).toBe(`Start ${lead.title}`);
        expect(hero.getAttribute('aria-label')).toBe(lead.camera ? `Start ${lead.title} with the camera` : `Start ${lead.title}`);
        expect(accessibleName(hero)).toBe(hero.getAttribute('aria-label'));
        expect(onSelectApp).not.toHaveBeenCalled();
        expect(onAuthorMode).not.toHaveBeenCalled();
        hero.click();
        expect(onSelectApp).toHaveBeenCalledTimes(1);
        expect(onSelectApp).toHaveBeenCalledWith(lead.id, lead.camera);
      }),
    );
  });

  it('puts the featured card first, and the hero before the first card in the document and in the tab order', () => {
    fc.assert(
      fc.property(arbSpecs.filter((s) => s.some((x) => x.featured === true)), (specs) => {
        const reg = registryOf(specs);
        const { root } = render(reg);
        const cards = [...root.querySelectorAll<HTMLElement>('[data-app]')];
        expect(cards.map((c) => c.dataset['app'])).toEqual(reg.apps.map((a) => a.id));
        expect(cards[0]?.dataset['app']).toBe(reg.featuredId);
        const hero = root.querySelector('.bones-hero-action') as HTMLElement;
        expect(hero.compareDocumentPosition(cards[0] as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const tabs = tabbables(root);
        expect(tabs[0]).toBe(hero);
        expect(tabs.indexOf(hero)).toBeLessThan(tabs.indexOf(cards[0] as HTMLElement));
        for (const e of operables(root)) expect(accessibleName(e), e.outerHTML).not.toBe('');
      }),
    );
  });

  it('shows no hero action, no primary button and an unchanged home when no App is featured', () => {
    fc.assert(
      fc.property(arbSpecs.map((s) => s.map((x) => ({ ...x, featured: x.featured === true ? false : x.featured }))), (specs) => {
        const reg = registryOf(specs);
        const { root } = render(reg);
        expect(root.querySelector('.bones-hero-action')).toBeNull();
        expect(primaryButtons(root)).toHaveLength(0);
        expect(buildHomeModel(reg, () => false).featured).toBeNull();
        expect([...root.querySelectorAll<HTMLElement>('[data-app]')].map((c) => c.dataset['app'])).toEqual(reference(specs).apps);
      }),
    );
  });

  it('shows no hero action for a featured App that failed to load, and lists it in the failures panel', () => {
    const reg = registryOf([{ id: 'ok', order: 1, featured: false, title: 'Fine', camera: false }], ['Bad']);
    const { root } = render(reg);
    expect(root.querySelector('.bones-hero-action')).toBeNull();
    expect(primaryButtons(root)).toHaveLength(0);
    const problems = root.querySelector('section.bones-panel[aria-labelledby="bones-problems-title"]');
    expect(problems?.querySelector('strong')?.textContent).toBe('Bad');
  });

  it('takes the words only from the manifest: the label is the verb and the manifest title, and the title is not changed', () => {
    const odd: Spec = { id: 'x', order: 1, featured: true, title: 'A <b>bold</b> "title" & more', camera: false };
    const { root } = render(registryOf([odd]));
    const hero = root.querySelector('.bones-hero-action') as HTMLElement;
    expect(hero.textContent).toBe('Start A <b>bold</b> "title" & more');
    expect(hero.querySelector('b')).toBeNull();
  });

  it('is at least 56px tall, with the primary style and the shared focus ring', () => {
    expect(css).toMatch(/\.bones-btn--primary\s*\{[^}]*min-height:\s*56px/);
    expect(base).toMatch(/:focus-visible\s*\{[^}]*outline:[^;}]*var\(--bones-focus-width\)/);
    const { root } = render(registryOf([{ id: 'x', order: 1, featured: true, title: 'T', camera: true }]));
    expect(root.querySelector('.bones-hero-action')?.classList.contains('bones-btn--primary')).toBe(true);
  });
});

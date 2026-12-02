// @vitest-environment jsdom
// This App's manifest picks the right card (app-abacus A30, Req 22.2, 22.8). It lives in the host `tests/` folder because it reads Skeleton internals.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { printManifest } from '../skeleton/manifest/print';
import { parseManifest } from '../skeleton/manifest/parse';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';
import { buildRegistry } from '../skeleton/shell/registry';
import type { LessonManifest } from '../skeleton/types/lesson';
import { primaryButtons } from '../skeleton/ui/components/button';

const text = readFileSync(join(import.meta.dirname, '../apps/abacus/lesson.json'), 'utf8');
const doc = JSON.parse(text) as Record<string, unknown> & { items: Array<Record<string, unknown>> };

/** The App's manifest with the parts today's parser does not know yet set aside (`demo` with no recording, Skeleton addition S5). */
function parseableAbacus(): { readonly text: string; readonly recordings: Set<string> } {
  const copy = structuredClone(doc);
  const recordings = new Set<string>();
  for (const it of copy.items) {
    delete it['demo'];
    const rel = `recordings/${String(it['id'])}.json`;
    it['recording'] = rel;
    recordings.add(`/apps/abacus/${rel}`);
  }
  return { text: JSON.stringify(copy), recordings };
}

/** A made-up other App: touch only, so it needs no recording. */
const other = (id: string, over: Partial<LessonManifest> = {}): LessonManifest => ({
  id, title: `Other ${id}`, description: `About ${id}`, order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'],
  items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...over,
});

function registryWith(...others: LessonManifest[]) {
  const a = parseableAbacus();
  const texts: Record<string, string> = { '/apps/abacus/lesson.json': a.text };
  for (const m of others) texts[`/apps/${m.id}/lesson.json`] = printManifest(m);
  return buildRegistry(texts, { recordingPaths: a.recordings });
}

function home(reg: ReturnType<typeof registryWith>) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const onSelectApp = vi.fn();
  renderHome(document, root, buildHomeModel(reg, (id) => id === 'abacus'), { onSelectApp, onAuthorMode: vi.fn() }, { reducedMotion: true });
  return { root, onSelectApp };
}

describe('the manifest of this App picks the right card (Req 22.2, 22.8)', () => {
  it('sets featured and order 1, and the Skeleton parser reads both', () => {
    expect(doc['featured']).toBe(true);
    expect(doc['order']).toBe(1);
    const a = parseableAbacus();
    const r = parseManifest(a.text, { recordingPaths: new Set([...a.recordings].map((p) => p.replace('/apps/abacus/', ''))) });
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
    if (r.ok) expect(r.manifest).toMatchObject({ featured: true, order: 1, practiceTest: true });
  });

  it('is the first card and its own door starts it (no hero action on the Hub), even when other Apps have a lower order and none is featured', () => {
    const reg = registryWith(other('alpha', { order: 0 }), other('beta', { order: -3 }), other('gamma', { order: 1 }));
    expect(reg.failures).toEqual([]);
    expect(reg.featuredId).toBe('abacus');
    expect(reg.apps.map((a) => a.id)).toEqual(['abacus', 'beta', 'alpha', 'gamma']);
    expect(reg.diagnostics).toBeUndefined();
    const { root, onSelectApp } = home(reg);
    expect([...root.querySelectorAll<HTMLElement>('[data-app]')][0]?.dataset['app']).toBe('abacus');
    expect(primaryButtons(root)).toHaveLength(0);
    expect(root.querySelector('.bones-hero-action')).toBeNull();
    const door = root.querySelector('[data-app="abacus"]') as HTMLButtonElement;
    // camera-mirror-fix 6.4: the abacus opens with touch and keys and the camera off (`airOptIn`), so the door says "Start" and not "with the camera".
    expect(door.getAttribute('aria-label')?.startsWith('Start Phantom Abacus')).toBe(true);
    expect(door.getAttribute('aria-label')).not.toContain('with the camera');
    expect(onSelectApp).not.toHaveBeenCalled();
    door.click();
    expect(onSelectApp).toHaveBeenCalledExactlyOnceWith('abacus', false);
  });

  it('wins by (order, id) when another App is also featured, and the diagnostic names the other', () => {
    const reg = registryWith(other('zulu', { order: 5, featured: true }), other('mid', { order: 2 }));
    expect(reg.featuredId).toBe('abacus');
    expect(reg.apps.map((a) => a.id)).toEqual(['abacus', 'mid', 'zulu']);
    expect(reg.diagnostics).toHaveLength(1);
    expect(reg.diagnostics?.[0]).toContain('"zulu"');
    expect(reg.diagnostics?.[0]).toContain('"abacus"');
    expect(home(reg).root.querySelectorAll('.bones-hero-action')).toHaveLength(0);
  });

  it('loses to another featured App with a lower order, which then leads and is started by its own door', () => {
    const reg = registryWith(other('early', { order: 0, featured: true }));
    expect(reg.featuredId).toBe('early');
    expect(reg.apps.map((a) => a.id)).toEqual(['early', 'abacus']);
    const { root, onSelectApp } = home(reg);
    (root.querySelector('[data-app="early"]') as HTMLButtonElement).click();
    expect(onSelectApp).toHaveBeenCalledExactlyOnceWith('early', false);
  });

  it('as written today (before the Skeleton reads `demo` with no recording), it shows no hero action and the App is in the failures panel', () => {
    const reg = buildRegistry({ '/apps/abacus/lesson.json': text }, { recordingPaths: new Set() });
    const parsed = parseManifest(text, { recordingPaths: new Set() });
    if (parsed.ok) {
      // Once S5 lands the file parses and the card leads.
      expect(reg.featuredId).toBe('abacus');
      return;
    }
    expect(reg.featuredId).toBeUndefined();
    expect(reg.failures.map((f) => f.appId)).toEqual(['abacus']);
    expect(home(reg).root.querySelector('.bones-hero-action')).toBeNull();
    // Whatever is wrong is only what is still pending in the Skeleton.
    expect(parsed.errors.filter((e) => !/^items\[\d+\]\.(?:demo|recording)$/.test(e.path))).toEqual([]);
  });
});

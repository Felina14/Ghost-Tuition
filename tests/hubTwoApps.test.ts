// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel } from '../skeleton/shell/home';
import { parseRoute } from '../skeleton/shell/router';

// camera-mirror-fix, task 2.4 (clause 3.5, P-M19): step 0 stays. The hub lists exactly Phantom Abacus (first, featured) and Photo Run (photo-run). Bones Sign and the two experimental apps stay
// loaded but off the hub, and their direct routes still resolve for development. Uses the real lesson files through the registry the home page uses.

describe('camera-mirror-fix preservation: the hub and the two apps (now Phantom Abacus and Photo Run)', () => {
  const registry = discoverRegistry();
  const model = buildHomeModel(registry, () => true);

  it('lists exactly Phantom Abacus then Photo Run on the hub, with Phantom Abacus featured', () => {
    expect(registry.failures).toEqual([]);
    expect(model.apps.map((a) => [a.id, a.title])).toEqual([['abacus', 'Phantom Abacus'], ['run', 'Photo Run']]);
    expect(model.featured?.id).toBe('abacus');
  });

  it('keeps Bones Sign and the two experimental apps loaded but off the hub', () => {
    const loaded = registry.apps.map((a) => a.manifest.id);
    for (const id of ['sign', 'ghostwriter', 'braille']) {
      expect(loaded, id).toContain(id);
      expect(model.apps.map((a) => a.id), id).not.toContain(id);
      expect(registry.apps.find((a) => a.manifest.id === id)?.manifest.hidden, id).toBe(true);
    }
  });

  it('every loaded app, hidden or not, still has a direct route', () => {
    const known = new Set(registry.apps.map((a) => a.manifest.id));
    for (const id of ['abacus', 'sign', 'ghostwriter', 'braille']) expect(parseRoute(`#/${id}`, known), id).toEqual({ kind: 'app', id });
    expect(parseRoute('#/', known)).toEqual({ kind: 'hub' });
  });
});

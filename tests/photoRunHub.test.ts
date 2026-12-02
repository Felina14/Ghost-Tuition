// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, renderHome } from '../skeleton/shell/home';

// Task 8.4: Photo Run is registered through the existing discovery and appears on the hub after Phantom Abacus; the hidden apps do not; the hub shows no app UI.

describe('Photo Run on the hub (Req 5.9)', () => {
  const registry = discoverRegistry();
  const model = buildHomeModel(registry, () => true);

  it('is found by the existing discovery, with no load failure', () => {
    expect(registry.failures).toEqual([]);
    const run = registry.apps.find((a) => a.id === 'run');
    expect(run?.manifest.title).toBe('Photo Run');
    expect(run?.path).toBe('/apps/run/lesson.json');
  });

  it('lists exactly Phantom Abacus, then Photo Run', () => {
    expect(model.apps.map((a) => a.title)).toEqual(['Phantom Abacus', 'Photo Run']);
  });

  it('leaves the hidden apps off the hub', () => {
    for (const id of ['sign', 'ghostwriter', 'braille']) expect(model.apps.map((a) => a.id), id).not.toContain(id);
  });

  it('renders two doors and the author door, and no app UI: no game, no setup, no camera, no picture chooser', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    renderHome(document, root, model, { onSelectApp: () => undefined, onAuthorMode: () => undefined }, { reducedMotion: true });
    const doors = [...root.querySelectorAll<HTMLElement>('.bones-app-list .bones-card:not(.bones-card--author)')].map((c) => c.dataset['app']);
    expect(doors).toEqual(['abacus', 'run']);
    for (const sel of ['.run-work', '.run-setup', '.playfield', 'canvas', 'video', 'input[type="file"]', '.scene-button']) expect(root.querySelector(sel), sel).toBeNull();
    expect(root.textContent).toContain('Photo Run');
    expect(root.textContent).not.toContain('Apps that could not be loaded');
  });
});

/// <reference types="vite/client" />
// Build_Time_Discovery (Req 22.1 to 22.3, 25.4). Vite replaces these globs at build time with the
// text of the matching files. This file reads text only: it imports no App code, lists no
// directory at runtime, and makes no network request.

import { diagnostic } from '../diagnostic';
import { buildRegistry, type Registry } from './registry';

const manifests = import.meta.glob<string>('/apps/*/lesson.json', { query: '?raw', import: 'default', eager: true });

// The manifests of the examples are lazy: Vite puts each in its own chunk, so with no `?examples=1` their text is never loaded and is not in the main bundle.
const exampleLoaders = import.meta.glob<string>('/examples/*/lesson.json', { query: '?raw', import: 'default' });

/** Bundled lesson.json texts, keyed by path. */
export const bundledManifests: Readonly<Record<string, string>> = manifests;

/**
 * Loads the example manifest texts, keyed by path. Called only when the examples switch is on. A manifest that cannot load is reported once and left out, so
 * the others still list.
 */
export async function loadExampleManifests(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    Object.entries(exampleLoaders).map(async ([path, load]) => {
      try {
        out[path] = await load();
      } catch (error) {
        diagnostic('examples', path, `could not load: ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );
  return out;
}

/** The registry of Apps found when the Skeleton was built, plus the example manifests in `extra` when the examples switch is on. Without `extra` it is the apps only. */
export function discoverRegistry(extra: Readonly<Record<string, string>> = {}): Registry {
  const registry = buildRegistry({ ...bundledManifests, ...extra });
  for (const note of registry.diagnostics ?? []) diagnostic('registry', 'featured', note);
  return registry;
}

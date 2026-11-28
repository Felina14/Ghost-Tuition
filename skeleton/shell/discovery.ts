/// <reference types="vite/client" />
// Build_Time_Discovery (Req 22.1 to 22.3, 25.4). Vite replaces these globs at build time with the
// text of the matching files. This file reads text only: it imports no App code, lists no
// directory at runtime, and makes no network request.

import { diagnostic } from '../diagnostic';
import { buildRegistry, type Registry } from './registry';

const manifests = import.meta.glob<string>('/apps/*/lesson.json', { query: '?raw', import: 'default', eager: true });
const recordings = import.meta.glob<string>('/apps/*/recordings/**/*.json', { query: '?raw', import: 'default', eager: true });

/** Bundled lesson.json texts, keyed by path. */
export const bundledManifests: Readonly<Record<string, string>> = manifests;
/** Bundled recording texts, keyed by path. */
export const bundledRecordings: Readonly<Record<string, string>> = recordings;

/** The registry of Apps found when the Skeleton was built. */
export function discoverRegistry(): Registry {
  const registry = buildRegistry(bundledManifests, { recordingPaths: new Set(Object.keys(bundledRecordings)) });
  for (const note of registry.diagnostics ?? []) diagnostic('registry', 'featured', note);
  return registry;
}

import { parseManifest } from '../manifest/parse';
import type { ManifestError } from '../manifest/validate';
import type { LessonManifest } from '../types/lesson';

export interface AppEntry {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly manifest: LessonManifest;
  /** The route id: the manifest `route`, else the App's folder name in lower case. The App opens at `#/<routeId>` (immersive-ui Req 1.2). `buildRegistry` always sets it; it is optional in the type only so hand-built entries in tests stay valid. */
  readonly routeId?: string;
  /** Path of the bundled lesson.json, for example `/apps/demo/lesson.json`. */
  readonly path: string;
}

export interface AppFailure {
  /** The App folder name, or the whole path when it has no `/apps/<name>/` form. */
  readonly appId: string;
  readonly path: string;
  readonly errors: readonly ManifestError[];
}

export interface Registry {
  /** Valid Apps: the Featured_App first when there is one, then the rest in `(order, id)` order. */
  readonly apps: readonly AppEntry[];
  /** Apps that failed parsing or lost a duplicate id, in path order. */
  readonly failures: readonly AppFailure[];
  /** The id of the Featured_App, present only when a valid App sets `featured`. A featured App that failed to load is never chosen. */
  readonly featuredId?: string;
  /** Notes about the registry that are not failures, present only when there are any. For example: several Apps set `featured`. */
  readonly diagnostics?: readonly string[];
}

/** The route id of an entry: its `routeId`, else its manifest `route`, else the folder name (lower case). */
function routeIdOf(app: AppEntry): string {
  return (app.routeId ?? app.manifest.route ?? appIdOf(app.path)).toLowerCase();
}
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function appIdOf(path: string): string {
  return /^\/(?:apps|examples)\/([^/]+)\//.exec(path)?.[1] ?? path;
}

/** True when a bundled manifest path is in the examples folder (`/examples/<name>/lesson.json`). Examples are listed after the apps and never displace one. */
export function isExamplePath(path: string): boolean {
  return /^\/examples\/[^/]+\//.test(path);
}

/**
 * Builds the registry from bundled manifest texts, keyed by path (Req 22.4 to 22.8). Valid Apps
 * are listed by `(order, id)`, then path, except that the Featured_App comes first (Req 22.2 of the featured-app spec): of the valid Apps
 * that set `featured`, the first by `(order, id)`. The others that set it are ordered normally and named in `diagnostics`. The result does not depend on the order in which the
 * texts are supplied: texts are processed in path order, and when two Apps share an id the one
 * that sorts later by `(order, id, path)` is excluded with an error naming the id.
 */
export function buildRegistry(manifestTexts: Readonly<Record<string, string>>): Registry {
  const valid: AppEntry[] = [];
  const failures: AppFailure[] = [];

  for (const path of Object.keys(manifestTexts).sort(byCodePoint)) {
    const result = parseManifest(manifestTexts[path] as string);
    if (result.ok) {
      const m = result.manifest;
      valid.push({ id: m.id, title: m.title, description: m.description, manifest: m, routeId: (m.route ?? appIdOf(path)).toLowerCase(), path });
    } else {
      failures.push({ appId: appIdOf(path), path, errors: result.errors });
    }
  }

  // Apps first, then examples, each by (order, id, path).
  valid.sort((a, b) => Number(isExamplePath(a.path)) - Number(isExamplePath(b.path)) || a.manifest.order - b.manifest.order || byCodePoint(a.id, b.id) || byCodePoint(a.path, b.path));

  // An example never displaces an app: one that shares an app's id or route is left out and named in a note (not a failure).
  const notes: string[] = [];
  const appIds = new Set(valid.filter((a) => !isExamplePath(a.path)).map((a) => a.id));
  const appRoutes = new Set(valid.filter((a) => !isExamplePath(a.path)).map(routeIdOf));
  for (let i = valid.length - 1; i >= 0; i--) {
    const entry = valid[i] as AppEntry;
    if (!isExamplePath(entry.path)) continue;
    const clash = appIds.has(entry.id) ? `id "${entry.id}"` : appRoutes.has(routeIdOf(entry)) ? `route "${routeIdOf(entry)}"` : null;
    if (clash === null) continue;
    notes.unshift(`The example at ${entry.path} uses the ${clash} of an app, so the example is left out.`);
    valid.splice(i, 1);
  }

  const apps: AppEntry[] = [];
  const firstById = new Map<string, AppEntry>();
  for (const app of valid) {
    const first = firstById.get(app.id);
    if (first) {
      failures.push({
        appId: appIdOf(app.path),
        path: app.path,
        errors: [{ path: 'id', message: `Duplicate app id "${app.id}": already provided by ${first.path}` }],
      });
    } else {
      firstById.set(app.id, app);
      apps.push(app);
    }
  }
  // Route ids: a repeated one removes the App that sorts later.
  const routed: AppEntry[] = [];
  const firstByRoute = new Map<string, AppEntry>();
  for (const app of apps) {
    const routeId = routeIdOf(app);
    const first = firstByRoute.get(routeId);
    if (first) {
      failures.push({ appId: appIdOf(app.path), path: app.path, errors: [{ path: 'route', message: `Duplicate route id "${routeId}": already used by app "${first.id}" (${first.path}). Set a different "route" for "${app.id}"` }] });
    } else {
      firstByRoute.set(routeId, app);
      routed.push(app);
    }
  }
  apps.length = 0;
  apps.push(...routed);
  failures.sort((a, b) => byCodePoint(a.path, b.path));
  const featured = apps.filter((a) => a.manifest.featured === true);
  const chosen = featured[0];
  if (chosen === undefined) return { apps, failures, ...(notes.length > 0 ? { diagnostics: notes } : {}) };
  const diagnostics = [...notes, ...(featured.length > 1 ? [`More than one app sets featured (${featured.map((a) => `"${a.id}"`).join(', ')}). "${chosen.id}" is the featured app; the others are listed normally.`] : [])];
  return {
    apps: [chosen, ...apps.filter((a) => a !== chosen)],
    failures,
    featuredId: chosen.id,
    ...(diagnostics.length > 0 ? { diagnostics } : {}),
  };
}

/** The route ids of the valid Apps. The router treats a hash that names one of them as an App route (immersive-ui Req 1.2). */
export function knownRouteIds(registry: Registry): ReadonlySet<string> {
  return new Set(registry.apps.map(routeIdOf));
}

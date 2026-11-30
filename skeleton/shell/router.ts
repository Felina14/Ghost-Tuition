import { AUTHOR_ROUTE_ID, AUTHOR_ROUTE_TITLE, ROUTE_ERROR_MESSAGE, ROUTE_TITLE_PREFIX, STYLEGUIDE_ROUTE_ID, STYLEGUIDE_ROUTE_TITLE } from '../constants';
import { diagnostic } from '../diagnostic';

export { UNKNOWN_ROUTE_MESSAGE } from '../constants';

/**
 * Every page of Ghost Tuition (immersive-ui Req 1.1). `app` carries a registered route id, never an App name. `unknown`
 * keeps the hash that matched nothing: the Hub is shown with a polite "locked door" line (Req 1.6).
 */
export type Route =
  | { readonly kind: 'hub' }
  | { readonly kind: 'app'; readonly id: string }
  | { readonly kind: 'author' }
  | { readonly kind: 'styleguide' }
  | { readonly kind: 'unknown'; readonly hash: string };

/**
 * Turns a URL hash into a page (pure and total). `''`, `#` and `#/` are the Hub. `#/<id>` is an App when `id` is one of
 * `knownIds`, Author Mode for `author`, the styleguide for `styleguide`. Case, a missing slash after `#` and a trailing slash
 * are ignored. Everything else, including a nested path, is `unknown`, so an unregistered id can never become `app`.
 */
export function parseRoute(hash: string, knownIds: ReadonlySet<string>): Route {
  const body = hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  if (hash !== '' && !hash.startsWith('#')) return { kind: 'unknown', hash };
  if (body === '') return { kind: 'hub' };
  if (body === AUTHOR_ROUTE_ID) return { kind: 'author' };
  if (body === STYLEGUIDE_ROUTE_ID) return { kind: 'styleguide' };
  if (knownIds.has(body)) return { kind: 'app', id: body };
  return { kind: 'unknown', hash };
}

/** The canonical hash of a route. The inverse of `parseRoute` for `hub`, `app`, `author` and `styleguide`; an `unknown` route gives back the hash it came from. */
export function routeHash(route: Route): string {
  switch (route.kind) {
    case 'hub':
      return '#/';
    case 'app':
      return `#/${route.id}`;
    case 'author':
      return `#/${AUTHOR_ROUTE_ID}`;
    case 'styleguide':
      return `#/${STYLEGUIDE_ROUTE_ID}`;
    case 'unknown':
      return route.hash;
  }
}

/** The document title of a route (Req 1.8): always "Ghost Tuition", then ": <name>" for a page that has one. `appTitle` is the App's own title for an `app` route. */
export function routeTitle(route: Route, appTitle?: string): string {
  switch (route.kind) {
    case 'hub':
    case 'unknown':
      return ROUTE_TITLE_PREFIX;
    case 'app': {
      const name = (appTitle ?? '').trim();
      return name === '' ? ROUTE_TITLE_PREFIX : `${ROUTE_TITLE_PREFIX}: ${name}`;
    }
    case 'author':
      return `${ROUTE_TITLE_PREFIX}: ${AUTHOR_ROUTE_TITLE}`;
    case 'styleguide':
      return `${ROUTE_TITLE_PREFIX}: ${STYLEGUIDE_ROUTE_TITLE}`;
  }
}

/** The page a route shows, for comparing two routes: two `unknown` routes are the same page (the Hub with the locked-door line). */
function pageKey(route: Route): string {
  return route.kind === 'app' ? `app:${route.id}` : route.kind;
}

/** Takes a page down: stops its session and tracker, releases the camera, closes voice, clears timers and listeners (Req 1.5). */
export type Teardown = () => void;

/**
 * What the router builds for each page. Each function builds that page and returns its teardown. `hub` also builds for an
 * unknown hash (`unknown` is that hash, else `null`) and, when a page threw while being built, with `error` set to the line to show.
 * A function that throws must first clean up whatever it built: the router has no teardown to call for a page that never returned one.
 */
export interface RouteViews {
  hub(unknown: string | null, error?: string): Teardown;
  app(id: string): Teardown;
  author(): Teardown;
  styleguide(): Teardown;
}

export interface RouterHost {
  readonly location: { readonly hash: string };
  addEventListener(type: 'hashchange', listener: () => void): void;
  removeEventListener(type: 'hashchange', listener: () => void): void;
}

export interface HashRouter {
  /** The route whose page is alive now. After a page failed to build this is the Hub. */
  current(): Route;
  stop(): void;
}

function build(route: Route, views: RouteViews): Teardown {
  switch (route.kind) {
    case 'hub':
      return views.hub(null);
    case 'unknown':
      return views.hub(route.hash);
    case 'app':
      return views.app(route.id);
    case 'author':
      return views.author();
    case 'styleguide':
      return views.styleguide();
  }
}

const noop: Teardown = () => undefined;

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Shows the page for the current hash and switches when it changes (Req 1.1, 1.3, 1.5). One page is alive at a time: the old
 * page is torn down before the new one is built, and a change to the same page does nothing. A page that throws while being
 * built is reported through `diagnostic` and the Hub is shown with `ROUTE_ERROR_MESSAGE`.
 * A teardown that throws is reported and never stops the switch. The set of known App ids is read on every change, so Apps that
 * load later are found.
 */
export function startHashRouter(host: RouterHost, knownIds: () => ReadonlySet<string>, views: RouteViews): HashRouter {
  let route: Route = { kind: 'hub' };
  let teardown: Teardown = noop;
  let stopped = false;

  const takeDown = (): void => {
    const t = teardown;
    teardown = noop;
    try {
      t();
    } catch (e) {
      diagnostic('router', pageKey(route), `teardown failed: ${describeError(e)}`);
    }
  };

  const show = (next: Route): void => {
    takeDown();
    try {
      teardown = build(next, views);
      route = next;
    } catch (e) {
      diagnostic('router', pageKey(next), `could not open the page: ${describeError(e)}`);
      route = { kind: 'hub' };
      try {
        teardown = views.hub(null, ROUTE_ERROR_MESSAGE);
      } catch (e2) {
        diagnostic('router', 'hub', `could not open the Hub: ${describeError(e2)}`);
        teardown = noop;
      }
    }
  };

  const onHash = (): void => {
    if (stopped) return;
    const next = parseRoute(host.location.hash, knownIds());
    if (pageKey(next) === pageKey(route)) return;
    show(next);
  };

  show(parseRoute(host.location.hash, knownIds()));
  host.addEventListener('hashchange', onHash);
  return {
    current: () => route,
    stop() {
      if (stopped) return;
      stopped = true;
      host.removeEventListener('hashchange', onHash);
      takeDown();
    },
  };
}

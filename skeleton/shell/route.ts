/** The two top-level pages: the app (home and everything after it) and the styleguide (visual-design Req 19.1). */
export type Route = 'home' | 'styleguide';

export interface LocationLike {
  readonly pathname: string;
  readonly hash: string;
}

const STYLEGUIDE_HASH = /^#\/?styleguide\/?$/i;

/**
 * Which page a location shows (pure). A hash route (`#/...`) decides when there is one, because it is the form that
 * works on static hosting with no rewrite rule; `#/` means home. Otherwise a path ending in `/styleguide` (with or
 * without a trailing slash, under any base path) is the styleguide, and everything else is home.
 */
export function routeOf(loc: LocationLike): Route {
  if (loc.hash.startsWith('#/') || STYLEGUIDE_HASH.test(loc.hash)) return STYLEGUIDE_HASH.test(loc.hash) ? 'styleguide' : 'home';
  return /\/styleguide$/i.test(loc.pathname.replace(/\/+$/, '')) ? 'styleguide' : 'home';
}

export interface RouterHost {
  readonly location: LocationLike;
  addEventListener(type: 'hashchange', listener: () => void): void;
  removeEventListener(type: 'hashchange', listener: () => void): void;
}

/** Shows a page and returns the function that takes it down again. */
export type RouteView = () => () => void;

export interface Router {
  current(): Route;
  stop(): void;
}

/**
 * Shows the page for the current location and switches when the hash changes. Only the page that is shown is ever
 * built: the styleguide never creates the shell, the tracker, the voice client or a relay connection (Req 19.7).
 */
export function startRouter(host: RouterHost, views: Readonly<Record<Route, RouteView>>): Router {
  let route = routeOf(host.location);
  let teardown = views[route]();
  const onHash = (): void => {
    const next = routeOf(host.location);
    if (next === route) return;
    teardown();
    route = next;
    teardown = views[route]();
  };
  host.addEventListener('hashchange', onHash);
  return {
    current: () => route,
    stop() {
      host.removeEventListener('hashchange', onHash);
      teardown();
    },
  };
}

import { parseRoute } from './router';

/** The two top-level pages: the app (home and everything after it) and the styleguide (visual-design Req 19.1). */
export type Route = 'home' | 'styleguide';

const NO_APPS: ReadonlySet<string> = new Set();

export interface LocationLike {
  readonly pathname: string;
  readonly hash: string;
}

/**
 * Which page a location shows (pure). A hash route (`#/...`) decides when there is one, because it is the form that
 * works on static hosting with no rewrite rule; `#/` means home. Otherwise a path ending in `/styleguide` (with or
 * without a trailing slash, under any base path) is the styleguide, and everything else is home. The hash itself is read by
 * `parseRoute` (shell/router.ts), the one place that turns a hash into a page; an App route or an unknown hash is "home" here,
 * because only the styleguide must skip building the shell.
 */
export function routeOf(loc: LocationLike): Route {
  const parsed = parseRoute(loc.hash, NO_APPS);
  if (loc.hash.startsWith('#/') || parsed.kind === 'styleguide') return parsed.kind === 'styleguide' ? 'styleguide' : 'home';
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

import { ACTIVE_GATE, type GateState } from '../gate/gate';
import { getAppRegistration, type AppRegistration } from './appRegistry';
import { leanFrame, type LeanFrame } from '../ui/components/leanFrame';
import { topBar, type TopBar } from '../ui/components/topbar';
import type { FrameHost } from '../ambient/layer';
import type { MotionStore } from '../ambient/motion';
import { UNKNOWN_ROUTE_MESSAGE } from '../constants';
import { buildHomeModel, renderHome, type HomeView } from './home';
import { knownRouteIds, type AppEntry, type Registry } from './registry';
import { parseRoute, routeHash, routeTitle, startHashRouter, type HashRouter, type Route, type RouterHost } from './router';

export type ShellView = 'home' | 'lesson';

export interface LessonMountContext {
  readonly app: AppEntry;
  readonly registration: AppRegistration | undefined;
  readonly container: HTMLElement;
  readonly gateState: () => GateState;
  /** Starts a new lesson session of the same App by the same path the home screen uses. Called with no arguments (Req 14.4). */
  readonly newSession: () => void;
  /**
   * The Stage the Shell drew for this screen (visual-design Req 9.1): its Top_Bar (with the back control), `main` (the
   * same element as `container`) and the footer for the speech bubble and primary action. Absent when the lesson is
   * mounted on its own (tests); the lesson screen then draws its own Stage inside `container`.
   */
  readonly chrome?: LessonChrome;
  /** The page-wide motion setting and the frame scheduler, for the Motion control and the ghosts. Absent in tests that need neither. */
  readonly motion?: MotionStore;
  readonly frames?: FrameHost;
  /** Goes back to the home screen (the recap's home action). */
  readonly leave?: () => void;
}

export interface LessonChrome {
  readonly topBar: TopBar;
  /** The work slot of the lean frame: the lesson's board goes here. */
  readonly main: HTMLElement;
  /** The tools tray's panel. Nothing is drawn at the foot of a lean screen. */
  readonly footer: HTMLElement;
  /** The one-screen frame the lesson fills (lean-ui). */
  readonly lean: LeanFrame;
}

export interface LessonMount {
  /** Starts the lesson. */
  start(): void;
  unmount(): void;
}

/** The window the Shell routes on: a hash that can be set, and its change event. Without one the Shell has no routes (tests). */
export interface ShellHost extends RouterHost {
  readonly location: { hash: string };
}

export interface ShellDeps {
  readonly doc: Document;
  readonly root: HTMLElement;
  readonly registry: Registry;
  /** The line under the home tagline. The host supplies it, so the Skeleton names no App. */
  readonly homeSubline?: string;
  readonly mountLesson: (ctx: LessonMountContext) => LessonMount;
  readonly getRegistration?: (appId: string) => AppRegistration | undefined;
  /** With a host the Shell shows the page for the hash (`#/`, `#/<app>`) and every door sets the hash, so the browser's Back button works (lean-ui Req 2). */
  readonly host?: ShellHost;
  /** The page-wide motion setting. With it, and `frames`, the Hub shows the Motion control and the drifting ghosts. */
  readonly motion?: MotionStore;
  /** Schedules the ghosts' frames (the browser build passes `window`). */
  readonly frames?: FrameHost;
}

export interface Shell {
  showHome(): void;
  view(): ShellView;
  destroy(): void;
}

/**
 * The Shell: the home screen and the lesson of the chosen App (Req 23). Every screen is plain DOM with native controls in reading order, and
 * every screen except home has a "Back to home" button. There is no camera: a lesson is Active until the learner pauses it.
 */
export function createShell(deps: ShellDeps): Shell {
  const { doc, root } = deps;
  const registrationOf = deps.getRegistration ?? getAppRegistration;
  let view: ShellView = 'home';
  let mount: LessonMount | null = null;
  let hubView: HomeView | null = null;
  let router: HashRouter | null = null;
  const host = deps.host;

  /** The one-screen frame of an App's lesson (lean-ui): a top bar with the back control, and the slots the lesson fills. */
  const leanScreen = (appName: string, appId: string): { readonly lean: LeanFrame; readonly bar: TopBar } => {
    root.replaceChildren();
    const lean = leanFrame(doc, { view: 'lesson' });
    lean.root.dataset['app'] = appId; // the App's theme is scoped to its own screen by this attribute
    const bar = topBar(doc, { appName, controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: () => shell.showHome() }] });
    lean.bar.append(bar.element);
    lean.work.setAttribute('aria-label', appName);
    root.append(lean.root);
    return { lean, bar };
  };

  function teardown(): void {
    mount?.unmount();
    mount = null;
    hubView?.destroy();
    hubView = null;
  }

  function startLesson(app: AppEntry): void {
    teardown();
    view = 'lesson';
    const { lean, bar } = leanScreen(app.title, app.id);
    mount = deps.mountLesson({
      app,
      registration: registrationOf(app.id),
      container: lean.work,
      gateState: () => ACTIVE_GATE,
      newSession: () => startLesson(app),
      chrome: { topBar: bar, main: lean.work, footer: lean.tray.panel, lean },
      ...(deps.motion ? { motion: deps.motion } : {}),
      ...(deps.frames ? { frames: deps.frames } : {}),
      leave: () => shell.showHome(),
    });
    mount.start();
  }

  function selectApp(appId: string): void {
    const app = deps.registry.apps.find((a) => a.id === appId);
    if (app) startLesson(app);
  }

  /** Leaves the current page for a route: through the hash when the Shell has a host, so history works. */
  function go(route: Route): void {
    if (host) host.location.hash = routeHash(route);
  }

  function renderHub(status?: string): void {
    teardown();
    view = 'home';
    hubView = renderHome(doc, root, buildHomeModel(deps.registry, deps.homeSubline), { onSelectApp: openApp }, { ...(status !== undefined ? { status } : {}), ...(deps.motion && deps.frames ? { motion: deps.motion, frames: deps.frames } : {}) });
  }

  /** A door was chosen. With routes the hash carries the choice. */
  function openApp(appId: string): void {
    const app = deps.registry.apps.find((a) => a.id === appId);
    if (!app) return;
    if (host) go({ kind: 'app', id: app.routeId ?? app.id });
    else selectApp(appId);
  }

  const shell: Shell = {
    showHome() {
      // With routes, going home is the Hub's hash. When the hash already shows the Hub, only the screen is redrawn.
      if (host && parseRoute(host.location.hash, knownRouteIds(deps.registry)).kind === 'app') {
        go({ kind: 'hub' });
        return;
      }
      renderHub();
    },
    view: () => view,
    destroy() {
      router?.stop();
      router = null;
      teardown();
      root.replaceChildren();
    },
  };
  if (host) {
    const appOf = (id: string): AppEntry | undefined => deps.registry.apps.find((a) => (a.routeId ?? a.id) === id);
    router = startHashRouter(host, () => knownRouteIds(deps.registry), {
      hub(unknown, error) {
        doc.title = routeTitle({ kind: 'hub' });
        renderHub(unknown !== null ? UNKNOWN_ROUTE_MESSAGE : error);
        return teardown;
      },
      app(id) {
        const app = appOf(id);
        doc.title = routeTitle({ kind: 'app', id }, app?.title);
        if (!app) {
          renderHub(UNKNOWN_ROUTE_MESSAGE);
          return teardown;
        }
        selectApp(app.id);
        return teardown;
      },
      styleguide() {
        // The host entry owns the styleguide page; the Shell only steps aside.
        doc.title = routeTitle({ kind: 'styleguide' });
        teardown();
        return teardown;
      },
    });
  }
  return shell;
}

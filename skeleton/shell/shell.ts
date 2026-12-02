// Note (skeleton-extensions task 2.2): a manifest with no landmarkers has no normalisation mode. The camera paths below are skipped for such Apps in tasks 5.1 and 15.1; until then `?? 'body'` keeps the types honest.
import type { GateEffect, GateState } from '../gate/gate';
import { DEFAULT_PEN_HAND } from '../manifest/validate';
import { requiredParts } from '../tracker/confidence';
import { createGateRunner, type DeliveredFrame } from '../tracker/runner';
import type { Tracker, TrackerConfig, TrackerDeps } from '../tracker/tracker';
import { renderCalibration, renderExplanation, renderUnavailable, unavailableView, type CalibrationPanel } from '../tracker/ui';
import type { LandmarkFrame, Side } from '../types/frame';
import { getAppRegistration, hasNonCameraPath, type AppRegistration } from './appRegistry';
import { stage, type Stage } from '../ui/components/stage';
import { leanFrame, type LeanFrame } from '../ui/components/leanFrame';
import { topBar, type TopBar } from '../ui/components/topbar';
import type { FrameHost } from '../ambient/layer';
import type { MotionStore } from '../ambient/motion';
import { UNKNOWN_ROUTE_MESSAGE } from '../constants';
import { buildHomeModel, renderHome, type HomeView } from './home';
import { knownRouteIds, type AppEntry, type Registry } from './registry';
import { parseRoute, routeHash, routeTitle, startHashRouter, type HashRouter, type Route, type RouterHost } from './router';

export type ShellView = 'home' | 'explanation' | 'unavailable' | 'calibrating' | 'lesson' | 'author';

/** Where the Tracker's output goes once a lesson is mounted. */
export interface LessonSink {
  onDeliver(frame: DeliveredFrame): void;
  onGateEffect(effect: GateEffect, state: GateState): void;
  onRawFrame(frame: LandmarkFrame): void;
}

/**
 * Where Air mode is, for an App that opts in to it (`airOptIn`). The shell tells the lesson screen, which shows the switch, the camera block and the notice.
 * `unavailable` carries one plain sentence for the dock; the camera is off again after it.
 */
export type AirStatus =
  | { readonly kind: 'off' }
  | { readonly kind: 'requesting' }
  | { readonly kind: 'calibrating' }
  | { readonly kind: 'on' }
  | { readonly kind: 'unavailable'; readonly message: string };

/** Turns the camera path on and off for a lesson that is already on screen, with no remount, so the learner's place and the board stay. */
export interface AirControl {
  enable(): void;
  disable(): void;
}

export interface LessonMountContext {
  readonly app: AppEntry;
  readonly registration: AppRegistration | undefined;
  /** False for the non-camera path. */
  readonly camera: boolean;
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
  /** The tracker's open camera stream for the decorative preview, or null. Absent on the non-camera path. */
  readonly cameraStream?: () => MediaStream | null;
  /** Goes back to the home screen (the recap's home action). */
  readonly leave?: () => void;
  /**
   * Tells the tracker which hands the current item needs, so only those can pause the lesson. Called when the first item is shown and whenever the item changes.
   * Absent on the non-camera path, where there is no tracker.
   */
  readonly setRequiredHands?: (hands: readonly Side[] | undefined) => void;
  /** Present only for an App with `airOptIn`: the lesson screen uses it to turn the camera path on and off in place. */
  readonly air?: AirControl;
}

export interface LessonChrome {
  readonly topBar: TopBar;
  /** The work slot of the lean frame: the calibration checklist and the lesson's board go here. */
  readonly main: HTMLElement;
  /** The tools tray's panel. Nothing is drawn at the foot of a lean screen. */
  readonly footer: HTMLElement;
  /** The one-screen frame the lesson fills (lean-ui). */
  readonly lean: LeanFrame;
}

export interface LessonMount {
  readonly sink: LessonSink;
  /** Starts the lesson without a camera (non-camera path). The camera path starts when calibration completes. */
  start(): void;
  unmount(): void;
  /** Where the calibration checklist goes: inside the You panel, beside the camera preview (Req 14.7). */
  calibrationHost?(): HTMLElement;
  /** Air mode moved (only for an App with `airOptIn`). */
  setAirStatus?(status: AirStatus): void;
}

export interface AuthorMount {
  unmount(): void;
}

/** What Author Mode gets from the Shell: a place to draw, the Apps to choose from, a Tracker factory and a way back. */
export interface AuthorMountContext {
  readonly container: HTMLElement;
  readonly registry: Registry;
  readonly createTracker: (config: TrackerConfig, callbacks: TrackerCallbacks) => Tracker;
  readonly leave: () => void;
  /** The Shell's Top_Bar with the back control, when the Shell drew the Stage. Without it Author Mode draws its own. */
  readonly topBar?: TopBar;
}

export type TrackerCallbacks = Pick<TrackerDeps, 'onDeliver' | 'onGateEffect' | 'onRawFrame' | 'onError' | 'onPerformanceMode'>;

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
  /** Makes a Tracker for an App. The browser build wires the real camera, models and timers. */
  readonly createTracker: (config: TrackerConfig, callbacks: TrackerCallbacks) => Tracker;
  readonly mountLesson: (ctx: LessonMountContext) => LessonMount;
  /** Author Mode arrives with its own task. Without it the home screen says it is not available. */
  readonly mountAuthor?: (ctx: AuthorMountContext) => AuthorMount;
  readonly hasNonCameraPath?: (appId: string) => boolean;
  readonly getRegistration?: (appId: string) => AppRegistration | undefined;
  /** With a host the Shell shows the page for the hash (`#/`, `#/<app>`, `#/author`) and every door sets the hash, so the browser's Back button works (lean-ui Req 2). */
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
 * The Shell: home screen, then the permission flow, Calibration and the lesson for the chosen App
 * (Req 23). Every screen is plain DOM with native controls in reading order. Escape closes the
 * explanation and unavailable screens, and every screen except home has a "Back to home" button.
 */
export function createShell(deps: ShellDeps): Shell {
  const { doc, root } = deps;
  const nonCamera = deps.hasNonCameraPath ?? hasNonCameraPath;
  const registrationOf = deps.getRegistration ?? getAppRegistration;
  let view: ShellView = 'home';
  let tracker: Tracker | null = null;
  let mount: LessonMount | null = null;
  let author: AuthorMount | null = null;
  let panel: CalibrationPanel | null = null;
  let lessonContainer: HTMLElement | null = null;
  let stopAir: (() => void) | null = null; // turns the Air mode tracker of the current lesson off, so no camera outlives its screen
  let hubView: HomeView | null = null;
  let router: HashRouter | null = null;
  const host = deps.host;
  let generation = 0; // bumps on every screen change, so late callbacks from a left App are ignored

  /** Draws a fresh Stage with a Top_Bar whose back control goes home (visual-design Req 18.3). */
  const frame = (viewName: ShellView, appName: string, opts: { readonly bottom?: boolean; readonly panels?: boolean; readonly appId?: string } = {}): { readonly s: Stage; readonly bar: TopBar } => {
    root.replaceChildren();
    const s = stage(doc, { view: viewName, ...(opts.bottom ? { bottom: true } : {}), ...(opts.panels ? { layout: 'panels' as const } : {}) });
    // An App's theme is scoped to its own stage by this attribute (the theme file's selectors start with `[data-app='<id>']`).
    if (opts.appId !== undefined) s.root.dataset['app'] = opts.appId;
    const bar = topBar(doc, { appName, controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: () => shell.showHome() }] });
    s.header.append(bar.element);
    // Screens without an h1 name their main region instead (Req 20.3).
    s.main.setAttribute('aria-label', appName);
    root.append(s.root);
    return { s, bar };
  };

  /** The one-screen frame of an App's lesson (lean-ui): a top bar with the back control, and the slots the lesson fills. */
  const leanScreen = (viewName: ShellView, appName: string, appId: string): { readonly lean: LeanFrame; readonly bar: TopBar } => {
    root.replaceChildren();
    const lean = leanFrame(doc, { view: viewName });
    lean.root.dataset['app'] = appId; // the App's theme is scoped to its own screen by this attribute
    const bar = topBar(doc, { appName, controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: () => shell.showHome() }] });
    lean.bar.append(bar.element);
    lean.work.setAttribute('aria-label', appName);
    root.append(lean.root);
    return { lean, bar };
  };

  function teardown(): void {
    generation++; // an Air mode tracker's callbacks check this, so a left screen hears nothing
    stopAir?.();
    stopAir = null;
    tracker?.leave();
    tracker = null;
    mount?.unmount();
    mount = null;
    author?.unmount();
    author = null;
    panel = null;
    lessonContainer = null;
    hubView?.destroy();
    hubView = null;
  }

  function showMessage(appName: string, title: string, message: string, retry: () => void, offerNonCamera: (() => void) | undefined, label?: string): void {
    view = 'unavailable';
    const { s } = frame('unavailable', appName);
    renderUnavailable(doc, s.main, { title, message, ...(offerNonCamera ? { nonCameraLabel: label ?? 'Continue without the camera' } : {}) }, { retry, ...(offerNonCamera ? { nonCamera: offerNonCamera } : {}) });
    s.main.firstElementChild?.setAttribute('aria-modal', 'true');
  }

  function startCamera(app: AppEntry): void {
    teardown();
    const mine = generation;
    const reg = registrationOf(app.id);
    const m = app.manifest;
    const penHand = m.inputs?.includes('air') === true ? (m.penHand ?? DEFAULT_PEN_HAND) : undefined;
    const required = requiredParts(m.landmarkers, m.requiredHands, m.normalisation ?? 'body', penHand);
    const offerNonCamera = nonCamera(app.id) ? (): void => startNoCamera(app) : undefined;
    const cfg: TrackerConfig = { declared: m.landmarkers, mode: m.normalisation ?? 'body', ...(m.requiredHands ? { requiredHands: m.requiredHands } : {}), ...(penHand ? { penHand } : {}), nonCameraPath: offerNonCamera !== undefined };

    const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A): void => {
      if (mine === generation) fn(...a);
    };
    const callbacks: TrackerCallbacks = {
      onDeliver: guard((f) => mount?.sink.onDeliver(f)),
      onRawFrame: guard((f) => {
        panel?.update(f.parts);
        mount?.sink.onRawFrame(f);
      }),
      onError: guard((_kind, message) => showMessage(app.title, 'Tracking could not start', `The tracking models could not be loaded (${message}). Check your connection and try again.`, () => startCamera(app), offerNonCamera)),
      onGateEffect: guard((effect, state) => {
        switch (effect.type) {
          case 'showExplanation':
            view = 'explanation';
            {
              const { s } = frame('explanation', app.title);
              renderExplanation(doc, s.main, { confirm: () => void tracker?.confirmCamera() });
              s.main.firstElementChild?.setAttribute('aria-modal', 'true');
            }
            return;
          case 'showUnavailable': {
            const v = unavailableView(effect.reason, effect.offerNonCameraPath);
            showMessage(app.title, v.title, v.message, () => startCamera(app), effect.offerNonCameraPath ? offerNonCamera : undefined, v.nonCameraLabel);
            return;
          }
          case 'startTracker': {
            view = 'calibrating';
            const { lean, bar } = leanScreen('calibrating', app.title, app.id);
            lessonContainer = lean.work;
            const chrome: LessonChrome = { topBar: bar, main: lean.work, footer: lean.tray.panel, lean };
            mount = deps.mountLesson({ app, registration: reg, camera: true, container: lean.work, ...(deps.motion ? { motion: deps.motion } : {}), ...(deps.frames ? { frames: deps.frames } : {}), gateState: () => tracker?.state() ?? state, newSession: () => startCamera(app), chrome, cameraStream: () => tracker?.stream?.() ?? null, leave: () => shell.showHome(), setRequiredHands: (hands) => tracker?.setRequiredHands?.(hands) });
            // The checklist sits in the You panel beside the camera preview; a mount without one gets a box of its own.
            let host = mount.calibrationHost?.();
            if (!host) {
              host = doc.createElement('div');
              lean.work.prepend(host);
            }
            panel = renderCalibration(doc, host, required, offerNonCamera ? { skip: offerNonCamera } : {});
            break;
          }
          case 'ready':
            view = 'lesson';
            panel?.destroy();
            panel = null;
            root.querySelector('.bones-stage, .bones-lean')?.setAttribute('data-view', 'lesson');
            break;
          default:
            break;
        }
        mount?.sink.onGateEffect(effect, state);
      }),
    };
    tracker = deps.createTracker(cfg, callbacks);
    tracker.launch();
  }

  function startNoCamera(app: AppEntry): void {
    teardown();
    const reg = registrationOf(app.id);
    view = 'lesson';
    const { lean, bar } = leanScreen('lesson', app.title, app.id);
    const container = lean.work;
    const runner = createGateRunner({
      mode: app.manifest.normalisation ?? 'body',
      onDeliver: () => undefined,
      onEffect: (e, s) => mount?.sink.onGateEffect(e, s),
    });
    runner.dispatch({ kind: 'launch', needsTracking: false, required: [], nonCameraPath: true });
    // An App with `airOptIn` opens with touch and keys and no camera; its lesson screen gets a way to turn the camera path on and off in place.
    const m = app.manifest;
    const airApp = m.airOptIn === true && m.landmarkers.length > 0;
    let airTracker: Tracker | null = null;
    let airPanel: CalibrationPanel | null = null;
    let airGeneration = 0; // bumps on every switch, so late callbacks from a tracker that was turned off are ignored
    const mine = generation;
    const alive = (g: number): boolean => mine === generation && g === airGeneration;
    // The lesson follows the tracker only once it has frames (Active or Paused). While it starts or calibrates, the touch-and-keys gate stays in charge, so
    // the learner can keep playing and can always turn Air mode off.
    const gateOf = (): GateState => {
      const t = airTracker?.state();
      return t !== undefined && (t.phase === 'Active' || t.phase === 'Paused') ? t : runner.state();
    };
    const airOff = (status: AirStatus): void => {
      airGeneration++;
      airPanel?.destroy();
      airPanel = null;
      const t = airTracker;
      airTracker = null;
      t?.leave(); // stops every camera track
      // A lesson the tracker had paused for tracking loss goes on by touch and keys.
      if (t !== null) mount?.sink.onGateEffect({ type: 'resume' }, runner.state());
      mount?.setAirStatus?.(status);
    };
    const enableAir = (): void => {
      if (!airApp || airTracker !== null) return;
      const g = ++airGeneration;
      const penHand = m.inputs?.includes('air') === true ? (m.penHand ?? DEFAULT_PEN_HAND) : undefined;
      const required = requiredParts(m.landmarkers, m.requiredHands, m.normalisation ?? 'body', penHand);
      const cfg: TrackerConfig = { declared: m.landmarkers, mode: m.normalisation ?? 'body', ...(m.requiredHands ? { requiredHands: m.requiredHands } : {}), ...(penHand ? { penHand } : {}), nonCameraPath: true };
      const fail = (message: string): void => airOff({ kind: 'unavailable', message });
      const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A): void => {
        if (alive(g)) fn(...a);
      };
      const callbacks: TrackerCallbacks = {
        onDeliver: guard((f) => mount?.sink.onDeliver(f)),
        onRawFrame: guard((f) => {
          airPanel?.update(f.parts);
          mount?.sink.onRawFrame(f);
        }),
        onError: guard(() => fail('The tracking models could not be loaded, so Air mode is off. Touch and the keyboard still work.')),
        onGateEffect: guard((effect, state) => {
          switch (effect.type) {
            case 'showExplanation':
              // The switch already said why the camera is needed, so turning it on is the learner's yes: ask for the camera now.
              void airTracker?.confirmCamera();
              return;
            case 'showUnavailable':
              fail(effect.reason === 'denied' ? 'Camera access was not allowed, so Air mode is off. Touch and the keyboard still work.' : 'No camera was found, so Air mode is off. Touch and the keyboard still work.');
              return;
            case 'startTracker': {
              mount?.setAirStatus?.({ kind: 'calibrating' });
              const host = mount?.calibrationHost?.();
              if (host) airPanel = renderCalibration(doc, host, required, {});
              break;
            }
            case 'ready':
              airPanel?.destroy();
              airPanel = null;
              mount?.setAirStatus?.({ kind: 'on' });
              break;
            default:
              break;
          }
          mount?.sink.onGateEffect(effect, state);
        }),
      };
      mount?.setAirStatus?.({ kind: 'requesting' });
      airTracker = deps.createTracker(cfg, callbacks);
      airTracker.launch();
    };
    stopAir = (): void => {
      airGeneration++;
      airPanel?.destroy();
      airPanel = null;
      airTracker?.leave();
      airTracker = null;
    };
    mount = deps.mountLesson({
      app,
      registration: reg,
      camera: false,
      container,
      gateState: airApp ? gateOf : runner.state,
      newSession: () => startNoCamera(app),
      chrome: { topBar: bar, main: lean.work, footer: lean.tray.panel, lean },
      ...(deps.motion ? { motion: deps.motion } : {}),
      ...(deps.frames ? { frames: deps.frames } : {}),
      leave: () => shell.showHome(),
      ...(airApp
        ? {
            cameraStream: () => airTracker?.stream?.() ?? null,
            setRequiredHands: (hands: readonly Side[] | undefined) => airTracker?.setRequiredHands?.(hands),
            air: { enable: enableAir, disable: () => airOff({ kind: 'off' }) },
          }
        : {}),
    });
    mount.start();
  }

  function selectApp(appId: string, camera: boolean): void {
    const app = deps.registry.apps.find((a) => a.id === appId);
    if (!app) return;
    // An App with no landmarkers has no camera flow, Calibration or loss watchdog, whatever the caller asked (Req 1.4, 1.5).
    if (camera && app.manifest.landmarkers.length > 0) startCamera(app);
    else startNoCamera(app);
  }

  /** Leaves the current page for a route: through the hash when the Shell has a host, so history works. */
  function go(route: Route): void {
    if (host) host.location.hash = routeHash(route);
  }

  function renderHub(status?: string): void {
    teardown();
    view = 'home';
    hubView = renderHome(doc, root, buildHomeModel(deps.registry, nonCamera, deps.homeSubline), { onSelectApp: openApp, onAuthorMode: openAuthor }, { ...(status !== undefined ? { status } : {}), ...(deps.motion && deps.frames ? { motion: deps.motion, frames: deps.frames } : {}) });
  }

  /** A door was chosen. With routes the hash carries the choice; the App's page decides the camera the same way the door did. */
  function openApp(appId: string, camera: boolean): void {
    const app = deps.registry.apps.find((a) => a.id === appId);
    if (!app) return;
    if (host) go({ kind: 'app', id: app.routeId ?? app.id });
    else selectApp(appId, camera);
  }

  function openAuthor(): void {
    if (host && deps.mountAuthor) go({ kind: 'author' });
    else showAuthor();
  }

  function showAuthor(): void {
    if (!deps.mountAuthor) {
      const note = root.querySelector('.bones-author-note') ?? doc.createElement('p');
      note.className = 'bones-author-note';
      note.setAttribute('role', 'status');
      note.textContent = 'Author Mode is not available in this build.';
      (root.querySelector('.bones-apps') ?? root.querySelector('main'))?.append(note);
      return;
    }
    teardown();
    view = 'author';
    const { s, bar } = frame('author', 'Make your own lesson');
    author = deps.mountAuthor({ container: s.main, registry: deps.registry, createTracker: deps.createTracker, leave: () => shell.showHome(), topBar: bar });
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && (view === 'explanation' || view === 'unavailable')) {
      e.preventDefault();
      shell.showHome();
    }
  };
  doc.addEventListener('keydown', onKey);

  const shell: Shell = {
    showHome() {
      // With routes, going home is the Hub's hash. When the hash already shows the Hub, only the screen is redrawn.
      if (host) {
        const kind = parseRoute(host.location.hash, knownRouteIds(deps.registry)).kind;
        if (kind === 'app' || kind === 'author') {
          go({ kind: 'hub' });
          return;
        }
      }
      renderHub();
    },
    view: () => view,
    destroy() {
      router?.stop();
      router = null;
      teardown();
      doc.removeEventListener('keydown', onKey);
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
        // The door's own rule: a touch-first App (`airOptIn`) or one with no landmarkers opens with no camera; the explanation screen still comes before any permission request.
        selectApp(app.id, app.manifest.landmarkers.length > 0 && app.manifest.airOptIn !== true);
        return teardown;
      },
      author() {
        doc.title = routeTitle({ kind: 'author' });
        if (deps.mountAuthor) showAuthor();
        else renderHub('Author Mode is not available in this build.');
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

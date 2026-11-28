// Note (skeleton-extensions task 2.2): a manifest with no landmarkers has no normalisation mode. The camera paths below are skipped for such Apps in tasks 5.1 and 15.1; until then `?? 'body'` keeps the types honest.
import type { GateEffect, GateState } from '../gate/gate';
import { DEFAULT_PEN_HAND } from '../manifest/validate';
import { requiredParts } from '../tracker/confidence';
import { createGateRunner, type DeliveredFrame } from '../tracker/runner';
import type { Tracker, TrackerConfig, TrackerDeps } from '../tracker/tracker';
import { renderCalibration, renderExplanation, renderUnavailable, unavailableView, type CalibrationPanel } from '../tracker/ui';
import type { LandmarkFrame } from '../types/frame';
import { getAppRegistration, hasNonCameraPath, type AppRegistration } from './appRegistry';
import { buildHomeModel, renderHome } from './home';
import type { AppEntry, Registry } from './registry';

export type ShellView = 'home' | 'explanation' | 'unavailable' | 'calibrating' | 'lesson' | 'author';

/** Where the Tracker's output goes once a lesson is mounted. */
export interface LessonSink {
  onDeliver(frame: DeliveredFrame): void;
  onGateEffect(effect: GateEffect, state: GateState): void;
  onRawFrame(frame: LandmarkFrame): void;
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
}

export interface LessonMount {
  readonly sink: LessonSink;
  /** Starts the lesson without a camera (non-camera path). The camera path starts when calibration completes. */
  start(): void;
  unmount(): void;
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
}

export type TrackerCallbacks = Pick<TrackerDeps, 'onDeliver' | 'onGateEffect' | 'onRawFrame' | 'onError' | 'onPerformanceMode'>;

export interface ShellDeps {
  readonly doc: Document;
  readonly root: HTMLElement;
  readonly registry: Registry;
  /** Makes a Tracker for an App. The browser build wires the real camera, models and timers. */
  readonly createTracker: (config: TrackerConfig, callbacks: TrackerCallbacks) => Tracker;
  readonly mountLesson: (ctx: LessonMountContext) => LessonMount;
  /** Author Mode arrives with its own task. Without it the home screen says it is not available. */
  readonly mountAuthor?: (ctx: AuthorMountContext) => AuthorMount;
  readonly hasNonCameraPath?: (appId: string) => boolean;
  readonly getRegistration?: (appId: string) => AppRegistration | undefined;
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
  let generation = 0; // bumps on every screen change, so late callbacks from a left App are ignored

  const backButton = (): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = 'Back to home';
    b.addEventListener('click', () => shell.showHome());
    return b;
  };

  function teardown(): void {
    generation++;
    tracker?.leave();
    tracker = null;
    mount?.unmount();
    mount = null;
    author?.unmount();
    author = null;
    panel = null;
    lessonContainer = null;
  }

  function showMessage(title: string, message: string, retry: () => void, offerNonCamera: (() => void) | undefined, label?: string): void {
    view = 'unavailable';
    renderUnavailable(doc, root, { title, message, ...(offerNonCamera ? { nonCameraLabel: label ?? 'Continue without the camera' } : {}) }, { retry, ...(offerNonCamera ? { nonCamera: offerNonCamera } : {}) });
    const section = root.firstElementChild;
    section?.setAttribute('aria-modal', 'true');
    root.append(backButton());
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
      onError: guard((_kind, message) => showMessage('Tracking could not start', `The tracking models could not be loaded (${message}). Check your connection and try again.`, () => startCamera(app), offerNonCamera)),
      onGateEffect: guard((effect, state) => {
        switch (effect.type) {
          case 'showExplanation':
            view = 'explanation';
            renderExplanation(doc, root, { confirm: () => void tracker?.confirmCamera() });
            root.firstElementChild?.setAttribute('aria-modal', 'true');
            root.append(backButton());
            return;
          case 'showUnavailable': {
            const v = unavailableView(effect.reason, effect.offerNonCameraPath);
            showMessage(v.title, v.message, () => startCamera(app), effect.offerNonCameraPath ? offerNonCamera : undefined, v.nonCameraLabel);
            return;
          }
          case 'startTracker': {
            view = 'calibrating';
            root.replaceChildren();
            root.append(backButton());
            const cal = doc.createElement('div');
            lessonContainer = doc.createElement('div');
            root.append(cal, lessonContainer);
            panel = renderCalibration(doc, cal, required);
            mount = deps.mountLesson({ app, registration: reg, camera: true, container: lessonContainer, gateState: () => tracker?.state() ?? state, newSession: () => startCamera(app) });
            break;
          }
          case 'ready':
            view = 'lesson';
            panel = null;
            root.querySelector('section[aria-label="Calibration"]')?.parentElement?.remove();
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
    root.replaceChildren();
    root.append(backButton());
    const container = doc.createElement('div');
    root.append(container);
    const runner = createGateRunner({
      mode: app.manifest.normalisation ?? 'body',
      onDeliver: () => undefined,
      onEffect: (e, s) => mount?.sink.onGateEffect(e, s),
    });
    runner.dispatch({ kind: 'launch', needsTracking: false, required: [], nonCameraPath: true });
    mount = deps.mountLesson({ app, registration: reg, camera: false, container, gateState: runner.state, newSession: () => startNoCamera(app) });
    mount.start();
  }

  function selectApp(appId: string, camera: boolean): void {
    const app = deps.registry.apps.find((a) => a.id === appId);
    if (!app) return;
    // An App with no landmarkers has no camera flow, Calibration or loss watchdog, whatever the caller asked (Req 1.4, 1.5).
    if (camera && app.manifest.landmarkers.length > 0) startCamera(app);
    else startNoCamera(app);
  }

  function showAuthor(): void {
    if (!deps.mountAuthor) {
      const note = root.querySelector('.bones-author-note') ?? doc.createElement('p');
      note.className = 'bones-author-note';
      note.setAttribute('role', 'status');
      note.textContent = 'Author Mode is not available in this build.';
      root.querySelector('main')?.append(note);
      return;
    }
    teardown();
    view = 'author';
    root.replaceChildren();
    root.append(backButton());
    const container = doc.createElement('div');
    root.append(container);
    author = deps.mountAuthor({ container, registry: deps.registry, createTracker: deps.createTracker, leave: () => shell.showHome() });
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
      teardown();
      view = 'home';
      renderHome(doc, root, buildHomeModel(deps.registry, nonCamera), { onSelectApp: selectApp, onAuthorMode: showAuthor });
    },
    view: () => view,
    destroy() {
      teardown();
      doc.removeEventListener('keydown', onKey);
      root.replaceChildren();
    },
  };
  return shell;
}

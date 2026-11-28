import { DEFAULT_ICON, type IconId } from '../ui/icons';
import type { AppFailure, Registry } from './registry';

export const PRACTICE_NOTICE = 'Bones is a practice companion, not a replacement for human teachers.';
export const NO_APPS_MESSAGE = 'No apps were found.';

export interface HomeApp {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The card icon: the manifest's, or the default (visual-design Req 12.5). */
  readonly icon: IconId;
  /** Who it is for, exactly as the manifest says, or null for no audience line. */
  readonly audience: string | null;
  /** The App offers a way to practise without the camera (Req 23.4). */
  readonly nonCameraPath: boolean;
  /** The App declares no landmarkers (touch or voice only): it has no camera flow at all (Req 1.4, 1.5). */
  readonly cameraless: boolean;
}

export interface HomeModel {
  readonly apps: readonly HomeApp[];
  readonly failures: readonly AppFailure[];
  readonly notice: string;
  readonly emptyMessage: string | null;
}

/** What the home screen shows (pure). `hasNonCameraPath` comes from the App registrations. */
export function buildHomeModel(registry: Registry, hasNonCameraPath: (appId: string) => boolean): HomeModel {
  const apps = registry.apps.map((a) => ({ id: a.id, title: a.title, description: a.description, icon: a.manifest.icon ?? DEFAULT_ICON, audience: a.manifest.audience ?? null, nonCameraPath: hasNonCameraPath(a.id), cameraless: a.manifest.landmarkers.length === 0 }));
  return { apps, failures: registry.failures, notice: PRACTICE_NOTICE, emptyMessage: apps.length === 0 ? NO_APPS_MESSAGE : null };
}

export interface HomeHandlers {
  /** The learner chose an App. `camera` is false for the non-camera path. */
  onSelectApp(appId: string, camera: boolean): void;
  onAuthorMode(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

/**
 * Draws the home screen into `root`: the notice, the list of Apps (or the "no apps" message), a
 * separate section for Apps that failed to load, and the Author Mode entry. Native buttons only,
 * in reading order, so Tab follows the page (Req 23.3, 27.1).
 */
export function renderHome(doc: Document, root: HTMLElement, model: HomeModel, handlers: HomeHandlers): void {
  root.replaceChildren();
  const main = el(doc, 'main');
  const title = el(doc, 'h1', 'Bones');
  title.id = 'bones-home-title';
  title.tabIndex = -1;
  main.setAttribute('aria-labelledby', title.id);
  main.append(title, el(doc, 'p', 'A friendly skeleton that teaches anything the body can do.'));

  const notice = el(doc, 'p', model.notice, 'bones-notice');
  notice.setAttribute('role', 'note');
  main.append(notice);

  const apps = el(doc, 'section');
  apps.setAttribute('aria-labelledby', 'bones-apps-title');
  const appsTitle = el(doc, 'h2', 'Apps');
  appsTitle.id = 'bones-apps-title';
  apps.append(appsTitle);
  if (model.emptyMessage !== null) {
    apps.append(el(doc, 'p', model.emptyMessage));
  } else {
    const list = el(doc, 'ul', undefined, 'bones-app-list');
    for (const app of model.apps) {
      const li = el(doc, 'li');
      const h = el(doc, 'h3', app.title);
      // An App with no landmarkers never asks for the camera: one plain Start button (Req 1.4, 1.5).
      const start = el(doc, 'button', app.cameraless ? 'Start' : 'Start with the camera');
      start.type = 'button';
      start.setAttribute('aria-label', app.cameraless ? `Start ${app.title}` : `Start ${app.title} with the camera`);
      start.addEventListener('click', () => handlers.onSelectApp(app.id, !app.cameraless));
      li.append(h, el(doc, 'p', app.description), start);
      if (app.nonCameraPath && !app.cameraless) {
        const alt = el(doc, 'button', 'Practise without the camera');
        alt.type = 'button';
        alt.setAttribute('aria-label', `Practise ${app.title} without the camera`);
        alt.addEventListener('click', () => handlers.onSelectApp(app.id, false));
        li.append(alt);
      }
      list.append(li);
    }
    apps.append(list);
  }
  main.append(apps);

  if (model.failures.length > 0) {
    const problems = el(doc, 'section');
    problems.setAttribute('aria-labelledby', 'bones-problems-title');
    const pt = el(doc, 'h2', 'Apps that could not be loaded');
    pt.id = 'bones-problems-title';
    problems.append(pt);
    const list = el(doc, 'ul', undefined, 'bones-problem-list');
    for (const f of model.failures) {
      const li = el(doc, 'li');
      li.append(el(doc, 'strong', f.appId));
      const errs = el(doc, 'ul');
      for (const e of f.errors) errs.append(el(doc, 'li', e.path === '' ? e.message : `${e.path}: ${e.message}`));
      li.append(errs);
      list.append(li);
    }
    problems.append(list);
    main.append(problems);
  }

  const author = el(doc, 'section');
  author.setAttribute('aria-labelledby', 'bones-author-title');
  const at = el(doc, 'h2', 'Make your own lessons');
  at.id = 'bones-author-title';
  const authorButton = el(doc, 'button', 'Open Author Mode');
  authorButton.type = 'button';
  authorButton.addEventListener('click', () => handlers.onAuthorMode());
  author.append(at, el(doc, 'p', 'Record a movement with your camera and save it as a lesson recording.'), authorButton);
  main.append(author);

  root.append(main);
  title.focus();
}

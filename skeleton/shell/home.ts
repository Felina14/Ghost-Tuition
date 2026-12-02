/// <reference types="vite/client" />
import { ambientLayer, type FrameHost } from '../ambient/layer';
import type { MotionStore } from '../ambient/motion';
import { AMBIENT_HUB_GHOSTS, CARD_NOTES_MAX } from '../constants';
import { diagnostic } from '../diagnostic';
import type { Rect } from '../stage/rect';
import type { DoorArt } from '../types/lesson';
import { bonesSvg } from '../ui/characters/bones';
import { appCard, authorCard } from '../ui/components/card';
import { panel } from '../ui/components/panel';
import { stage } from '../ui/components/stage';
import { motionBarControl } from '../ui/components/motionToggle';
import { PRODUCT_NAME, topBar } from '../ui/components/topbar';
import { DEFAULT_ICON, type IconId } from '../ui/icons';
import { sceneSvg } from '../ui/scene';
import type { AppFailure, Registry } from './registry';

/** The one disclaimer line of the Hub, in the footer (lean-ui Req 1.6). Shown once, not on the doors. */
export const FOOTER_LINE = 'Ghost Tuition is a practice companion, not a replacement for teachers.';
export const PRACTICE_NOTICE = FOOTER_LINE;
export const NO_APPS_MESSAGE = 'No apps were found.';

export interface HomeApp {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The card icon: the manifest's, or the default (visual-design Req 12.5). */
  readonly icon: IconId;
  /** The picture on the door, from the manifest's `doorArt`. Absent: the plain icon. */
  readonly doorArt?: DoorArt;
  /** Who it is for, exactly as the manifest says, or null for no audience line. */
  readonly audience: string | null;
  /** The App offers a way to practise without the camera (Req 23.4). */
  readonly nonCameraPath: boolean;
  /** The App declares no landmarkers (touch or voice only): it has no camera flow at all (Req 1.4, 1.5). */
  readonly cameraless: boolean;
  /** The manifest's `lessonNotes`, shown on the card. Absent when it has none. */
  readonly notes?: readonly string[];
}

/** The App the hero action starts (Req 22.3). */
export interface HomeFeatured {
  readonly id: string;
  /** The title exactly as the manifest gives it. */
  readonly title: string;
  readonly cameraless: boolean;
}

export interface HomeModel {
  readonly apps: readonly HomeApp[];
  /** The Featured_App, or null when no App is featured: then there is no hero action and the home is unchanged (Req 22.4). */
  readonly featured: HomeFeatured | null;
  readonly failures: readonly AppFailure[];
  readonly notice: string;
  /** The line under the tagline, supplied by the host (the Skeleton names no App). Absent: no line. */
  readonly subline?: string;
  readonly emptyMessage: string | null;
}

/** What the home screen shows (pure). `hasNonCameraPath` comes from the App registrations. */
export function buildHomeModel(registry: Registry, hasNonCameraPath: (appId: string) => boolean, subline?: string): HomeModel {
  const apps = registry.apps.filter((a) => a.manifest.hidden !== true).map((a) => ({ id: a.id, title: a.title, description: a.description, icon: a.manifest.icon ?? DEFAULT_ICON, ...(a.manifest.doorArt !== undefined ? { doorArt: a.manifest.doorArt } : {}), audience: a.manifest.audience ?? null, nonCameraPath: hasNonCameraPath(a.id), cameraless: a.manifest.landmarkers.length === 0 || a.manifest.airOptIn === true, ...(a.manifest.lessonNotes && a.manifest.lessonNotes.length > 0 ? { notes: a.manifest.lessonNotes } : {}) }));
  const lead = registry.featuredId === undefined ? undefined : apps.find((a) => a.id === registry.featuredId);
  const featured = lead ? { id: lead.id, title: lead.title, cameraless: lead.cameraless } : null;
  return { apps, featured, failures: registry.failures, notice: PRACTICE_NOTICE, ...(subline !== undefined ? { subline } : {}), emptyMessage: apps.length === 0 ? NO_APPS_MESSAGE : null };
}

export interface HomeHandlers {
  /** The learner chose an App. `camera` is false for the non-camera path. */
  onSelectApp(appId: string, camera: boolean): void;
  onAuthorMode(): void;
}

export const HOME_TAGLINE = 'Free after-school lessons from a skeleton who never goes home.';
export const APPS_HEADING = 'Pick something to practise';

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

export interface HomeOptions {
  readonly reducedMotion?: boolean;
  /** One polite status line above the doors (the locked-door line for an unknown route, or the line after a failed page). */
  readonly status?: string;
  /** The page-wide motion setting. With it the Hub gets the Motion control and the drifting ghosts. */
  readonly motion?: MotionStore;
  /** Schedules the ghosts' frames. Needed with `motion`; the browser build passes `window`. */
  readonly frames?: FrameHost;
}

export interface HomeView {
  /** Stops the ghosts and the resize watching. The screen itself is replaced by whoever renders next. */
  destroy(): void;
}

/**
 * Draws the Hub (lean-ui Req 1): the night scene behind, the hero (Bones waving and the tagline as the page heading),
 * one door per visible App followed by the "Make your own lesson" door, and the single disclaimer line in the footer.
 * Every door is a native button in reading order. The words on a door are the App's own title, description and audience;
 * the Skeleton adds only generic verbs, never App-specific text. No camera control and no load error is on the Hub; in a
 * development build a collapsed list of Apps that failed to load sits at the bottom, and every failure is reported through `diagnostic`.
 */
export function renderHome(doc: Document, root: HTMLElement, model: HomeModel, handlers: HomeHandlers, opts: HomeOptions = {}): HomeView {
  root.replaceChildren();
  const s = stage(doc, { view: 'home' });
  const bar = topBar(doc, { appName: PRODUCT_NAME, controls: opts.motion ? [motionBarControl(opts.motion)] : [] });
  s.header.append(bar.element);

  const hero = el(doc, 'section', undefined, 'bones-hero');
  const title = el(doc, 'h1', HOME_TAGLINE, 'bones-hero-title');
  title.id = 'bones-home-title';
  title.tabIndex = -1;
  hero.setAttribute('aria-labelledby', title.id);
  s.main.setAttribute('aria-labelledby', title.id);
  const art = el(doc, 'div', undefined, 'bones-hero-art');
  art.append(bonesSvg(doc, { expression: 'happy', size: 200, waving: true, ...(opts.reducedMotion !== undefined ? { reducedMotion: opts.reducedMotion } : {}) }));
  const words = el(doc, 'div', undefined, 'bones-hero-words');
  words.append(title);
  if (model.subline !== undefined && model.subline.trim() !== '') words.append(el(doc, 'p', model.subline, 'bones-hero-subline'));
  hero.append(art, words);
  s.main.append(hero);

  if (opts.status !== undefined && opts.status.trim() !== '') {
    const status = el(doc, 'p', opts.status, 'bones-hub-status');
    status.setAttribute('role', 'status');
    s.main.append(status);
  }

  const apps = el(doc, 'section', undefined, 'bones-apps');
  apps.setAttribute('aria-labelledby', 'bones-apps-title');
  const appsTitle = el(doc, 'h2', APPS_HEADING);
  appsTitle.id = 'bones-apps-title';
  apps.append(appsTitle);
  if (model.emptyMessage !== null) apps.append(el(doc, 'p', model.emptyMessage, 'bones-empty'));
  const grid = el(doc, 'ul', undefined, model.apps.length > 0 ? 'bones-card-grid bones-app-list' : 'bones-card-grid');
  for (const app of model.apps) {
    const li = el(doc, 'li', undefined, 'bones-app-item');
    // An App with no landmarkers never asks for the camera: the card just starts it (Req 1.4, 1.5).
    const action = app.cameraless ? 'Start' : 'Start with the camera';
    const card = appCard(doc, { title: app.title, description: app.description, audience: app.audience, icon: app.icon, ...(app.notes ? { notes: app.notes.slice(0, CARD_NOTES_MAX) } : {}), onStart: () => handlers.onSelectApp(app.id, !app.cameraless) });
    card.dataset['app'] = app.id;
    const descId = `bones-card-${app.id}-desc`;
    const line = card.querySelector('.bones-card-line');
    if (line) line.id = descId;
    card.setAttribute('aria-describedby', descId);
    card.setAttribute('aria-label', app.cameraless ? `Start ${app.title}` : `Start ${app.title} with the camera`);
    if (app.audience !== null) card.setAttribute('aria-label', `${card.getAttribute('aria-label')}. ${app.audience}`);
    card.querySelector('.bones-card-text')?.append(el(doc, 'span', action, 'bones-card-action'));
    li.append(card);
    grid.append(li);
  }
  const authorLi = el(doc, 'li', undefined, 'bones-author-item');
  authorLi.append(authorCard(doc, { onOpen: () => handlers.onAuthorMode() }));
  grid.append(authorLi);
  apps.append(grid);
  s.main.append(apps);

  // Load errors never reach a learner: they go to the diagnostic log, and a development build also lists them here (Req 1.8).
  for (const f of model.failures) diagnostic('registry', f.appId, f.errors.map((e) => (e.path === '' ? e.message : `${e.path}: ${e.message}`)).join('; '));
  if (import.meta.env.DEV && model.failures.length > 0) {
    const details = el(doc, 'details', undefined, 'bones-dev-details');
    details.append(el(doc, 'summary', 'Development: apps that failed to load'));
    const problems = panel(doc, { title: 'Apps that could not be loaded', titleId: 'bones-problems-title' });
    const list = el(doc, 'ul', undefined, 'bones-problem-list');
    for (const f of model.failures) {
      const li = el(doc, 'li');
      li.append(el(doc, 'strong', f.appId));
      const errs = el(doc, 'ul');
      for (const e of f.errors) errs.append(el(doc, 'li', e.path === '' ? e.message : `${e.path}: ${e.message}`));
      li.append(errs);
      list.append(li);
    }
    problems.body.append(list);
    details.append(problems.element);
    s.main.append(details);
  }

  const footer = el(doc, 'footer', undefined, 'bones-hub-footer');
  const notice = el(doc, 'p', model.notice, 'bones-notice');
  notice.setAttribute('role', 'note');
  footer.append(notice);
  s.root.append(footer);

  root.append(sceneSvg(doc), s.root);

  // The drifting ghosts: behind the content, and kept out of the top bar (the title and its controls), the hero, the doors and the footer (Req 5.1, 5.3).
  let destroyLayer: () => void = () => undefined;
  const win = doc.defaultView;
  if (opts.motion && opts.frames) {
    const layer = ambientLayer(doc, opts.frames, opts.motion, AMBIENT_HUB_GHOSTS);
    root.append(layer.element);
    const refresh = (): void => {
      if (!win) return;
      layer.setBounds({ x: 0, y: 0, w: win.innerWidth, h: win.innerHeight });
      const rects: Rect[] = [];
      for (const e of [bar.element, hero, ...grid.querySelectorAll<HTMLElement>('li'), footer]) {
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
      }
      layer.setKeepOut(rects);
    };
    refresh();
    win?.addEventListener('resize', refresh);
    const motion = opts.motion;
    const unsub = motion.subscribe(() => bar.add([motionBarControl(motion)]));
    destroyLayer = () => {
      win?.removeEventListener('resize', refresh);
      unsub();
      layer.destroy();
    };
  }

  title.focus();
  return { destroy: destroyLayer };
}

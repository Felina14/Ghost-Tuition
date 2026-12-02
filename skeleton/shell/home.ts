/// <reference types="vite/client" />
import type { FrameHost } from '../ambient/layer';
import { createMotionStore, type MotionStore } from '../ambient/motion';
import { LOOK_HOME_GHOSTS } from '../constants';
import { diagnostic } from '../diagnostic';
import { hubLayout, type HubLayout } from '../stage/hubLayout';
import type { Rect } from '../stage/rect';
import type { DoorArt } from '../types/lesson';
import type { DoorPreviewFactory } from '../types/doorPreview';
import { getAppRegistration } from './appRegistry';
import { button } from '../ui/components/button';
import { doorArt } from '../ui/components/doorArt';
import { createDoor, doorGroupRect, type Door } from '../home/doorFrame';
import { createWalkIn } from '../home/doorWalkIn';
import { infoSheet } from '../ui/components/infoSheet';
import { motionBarControl } from '../ui/components/motionToggle';
import { PRODUCT_NAME, topBar, type BarControl } from '../ui/components/topbar';
import { DEFAULT_ICON, type IconId } from '../ui/icons';
import { bellCentre, sceneLayers, sliceToScreen } from '../ui/sceneLayers';
import { bubbleKeepOut, bubbleRect, createBonesPlay, createHomeBubble } from '../home/bonesPlay';
import { createGhostField } from '../home/ghostsPlay';
import { createBell } from '../home/pumpkinsBell';
import { applyParallax, easeOffsets, layerOffsets } from '../home/layers';
import { createHomeLoop } from '../home/homeLoop';
import { applyGate, createMotionGate } from '../home/motionGate';
import { ARRIVAL_STEPS, arrivalEndMs, shouldArrive, type ArrivalStorage } from '../home/arrival';
import { HOME_CONTROL_NAMES } from '../home/copy';
import { createHomeSound, type HomeSound } from '../home/homeSound';
import type { Point } from '../home/parallax';
import type { AppFailure, Registry } from './registry';

/** The one disclaimer line of the Hub. In the info sheet the About link opens (screens-look Req 3.14), never on the screen. */
export const FOOTER_LINE = 'Ghost Tuition is a practice companion, not a replacement for teachers.';
export const PRACTICE_NOTICE = FOOTER_LINE;
export const NO_APPS_MESSAGE = 'No apps were found.';

export interface HomeApp {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The card icon: the manifest's, or the default (visual-design Req 12.5). */
  readonly icon: IconId;
  /** The route id: the door links to `#/<route>`. */
  readonly route: string;
  /** The picture on the door, from the manifest's `doorArt`. Absent: the plain icon. */
  readonly doorArt?: DoorArt;
  /** The App's live preview for its door, from its registration. Absent: the door shows its picture only. */
  readonly doorPreview?: DoorPreviewFactory;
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
  const apps = registry.apps.filter((a) => a.manifest.hidden !== true).map((a) => ({ id: a.id, route: (a.routeId ?? a.manifest.route ?? a.id).toLowerCase(), title: a.title, description: a.description, icon: a.manifest.icon ?? DEFAULT_ICON, ...(a.manifest.doorArt !== undefined ? { doorArt: a.manifest.doorArt } : {}), ...(getAppRegistration(a.id)?.doorPreview !== undefined ? { doorPreview: getAppRegistration(a.id)?.doorPreview as DoorPreviewFactory } : {}), audience: a.manifest.audience ?? null, nonCameraPath: hasNonCameraPath(a.id), cameraless: a.manifest.landmarkers.length === 0 || a.manifest.airOptIn === true, ...(a.manifest.lessonNotes && a.manifest.lessonNotes.length > 0 ? { notes: a.manifest.lessonNotes } : {}) }));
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
  /** The random source for Bones' tricks and the ghosts' new places. `Math.random` unless a test forces it. */
  readonly random?: () => number;
  /** The Hub's sounds. The browser build makes its own; a test passes a stand-in. */
  readonly sound?: HomeSound;
  /** Where the arrival is remembered for the visit. `sessionStorage` unless a test passes one. */
  readonly storage?: ArrivalStorage;
}

export interface HomeView {
  /** Stops the ghosts and the resize watching. The screen itself is replaced by whoever renders next. */
  destroy(): void;
}

/** The heading of the door list. Heard, not shown: the doors say what they are (Look bar: few words on the screen). */
export const DOORS_HEADING = APPS_HEADING;
/** The title of the info sheet the About link opens. */
export const ABOUT_TITLE = `About ${PRODUCT_NAME}`;
export const ABOUT_LABEL = 'About';

/**
 * Draws the Hub (screens-look Req 3): a night scene filling the screen, the title "Ghost Tuition" and one line, Bones waving, one door per visible App
 * (each a link to its route with a small live picture and its title), and a small About link in a corner that opens the info sheet with the one
 * disclaimer. No paragraph, no "Make your own lesson" door, no camera control and no load error on the Hub. Every slot is placed at its `hubLayout()`
 * rectangle, so nothing scrolls. The Skeleton names no App: the doors, their titles and their pictures come from the manifests.
 */
export function renderHome(doc: Document, root: HTMLElement, model: HomeModel, handlers: HomeHandlers, opts: HomeOptions = {}): HomeView {
  root.replaceChildren();
  const hub = el(doc, 'div', undefined, 'bones-hub');
  hub.dataset['view'] = 'home';
  const header = el(doc, 'header', undefined, 'bones-hub-bar');
  // The Hub's sounds (home-alive Req 7): nothing plays until the first click or key, and then only with the sound toggle on. Off by default.
  const sound = opts.sound ?? createHomeSound();
  // The sound toggle changes in place (`setPressed`), so keyboard focus stays on it: `aria-pressed` and the icon change together, not colour alone.
  const soundControl = (): BarControl => ({ id: 'ambience', label: HOME_CONTROL_NAMES.sound, icon: 'voice-on', offIcon: 'voice-off', pressed: sound.isOn(), onClick: () => { sound.setOn(!sound.isOn()); bar.setPressed('ambience', sound.isOn()); } });
  const bar = topBar(doc, { appName: PRODUCT_NAME, controls: [...(opts.motion ? [motionBarControl(opts.motion)] : []), soundControl()] });
  bar.setIconOnly(true);
  header.append(bar.element);
  // The toggles are moved out of the header into their own group, which comes after the main part in the document. The header (the product's name) stays first,
  // and the Tab order is Bones, the doors, the bell, then the Motion and sound toggles, then About (Req 10.2). The group is placed at the top right by home.css.
  const controls = el(doc, 'div', undefined, 'bones-topbar bones-topbar--icons bones-hub-controls');
  const toggles = bar.element.querySelector('.bones-bar-controls');
  if (toggles) controls.append(toggles);

  const main = el(doc, 'main', undefined, 'bones-hub-main');
  // The title is one label for screen readers; its letters are drawn one by one so they can drop in (Req 6.5).
  const title = el(doc, 'h1', undefined, 'bones-hub-title');
  title.setAttribute('aria-label', PRODUCT_NAME);
  let letterIndex = 0;
  for (const ch of PRODUCT_NAME) {
    const part = el(doc, 'span', ch, ch.trim() === '' ? 'bones-hub-title-space' : 'bones-hub-title-letter');
    part.setAttribute('aria-hidden', 'true');
    if (ch.trim() !== '') {
      const step = ARRIVAL_STEPS.filter((x) => x.what === 'letter')[letterIndex];
      if (step) part.style.animationDelay = `${step.at}ms`;
      letterIndex += 1;
    }
    title.append(part);
  }
  title.id = 'bones-home-title';
  title.tabIndex = -1;
  main.setAttribute('aria-labelledby', title.id);
  // One line under the title, or the status of the moment (an unknown route) in its place, or the empty message. Never a paragraph.
  const status = opts.status !== undefined && opts.status.trim() !== '' ? opts.status : null;
  const line = el(doc, 'div', status ?? model.emptyMessage ?? model.subline ?? '', 'bones-hub-line');
  if (status !== null) {
    line.setAttribute('role', 'status');
    line.classList.add('bones-hub-status');
  }
  // The five-layer night scene (home-alive Req 1, 2): decorative, behind everything. The crooked schoolhouse and its bell live in it.
  const scene = sceneLayers(doc);
  // One motion gate for the whole Hub: the device setting, the Motion toggle and the tab's visibility (home-alive, "Motion gate").
  // No page-wide motion store means the host did not ask for motion: the Hub then stands still (no zoom, no tricks, no drift), as before.
  const motion = opts.motion ?? createMotionStore({ reduced: true });
  const gate = createMotionGate(motion, doc);
  const random = opts.random ?? Math.random;
  // Bones is one button: his head and eyes follow the pointer, he waves when it is near, and a click or Enter does a trick and a line in the bubble (Req 3).
  const bubble = createHomeBubble(doc);
  const bones = createBonesPlay({ doc, random, gate, say: bubble.say, onTrick: () => sound.play('rattle'), ...(opts.reducedMotion !== undefined ? { reducedMotion: opts.reducedMotion } : {}) });
  const teacher = el(doc, 'div', undefined, 'bones-hub-teacher');
  teacher.append(bones.element);
  const doorsTitle = el(doc, 'h2', DOORS_HEADING, 'bones-sr-only');
  doorsTitle.id = 'bones-apps-title';
  const grid = el(doc, 'ul', undefined, 'bones-hub-doors');
  grid.setAttribute('aria-labelledby', doorsTitle.id);
  const doorEls: HTMLElement[] = [];
  const doors: Door[] = [];
  const walk = createWalkIn({ gate, win: doc.defaultView });
  for (const app of model.apps) {
    // A door (home-alive Req 5): planks on iron hinges in an arched frame, a lantern above, the App's live preview in the doorway. One click or
    // Enter walks in; the link goes to the route either way, and the handler lets the Shell open the App without a page reload.
    const door = createDoor({ doc, gate, walk }, { id: app.id, title: app.title, href: `#/${app.route}`, art: doorArt(doc, app.doorArt, app.icon), preview: app.doorPreview, onOpen: () => sound.play('creak'), onEnter: () => handlers.onSelectApp(app.id, !app.cameraless) });
    doors.push(door);
    grid.append(door.item);
    doorEls.push(door.item);
  }
  // The bell on the schoolhouse tower: a button laid over the drawn bell (Req 8).
  const drawnBell = scene.root.querySelector('.bones-home-bell');
  const bell = createBell({ doc, gate, bell: drawnBell ?? doc.createElement('span'), onRing: () => sound.play('bell') });
  main.append(title, line, teacher, doorsTitle, grid, bell.element);

  // The one disclaimer lives in the info sheet, opened by a small About link in the corner (Look bar).
  const sheet = infoSheet(doc, { title: ABOUT_TITLE, sections: [{ heading: PRODUCT_NAME, body: [model.notice] }] });
  const about = button(doc, { label: ABOUT_LABEL, variant: 'secondary', icon: 'info' });
  about.classList.add('bones-hub-about');
  about.addEventListener('click', () => sheet.open(about));

  // Load errors never reach a learner: they go to the diagnostic log, and a development build also lists them, collapsed, in the info sheet.
  for (const f of model.failures) diagnostic('registry', f.appId, f.errors.map((e) => (e.path === '' ? e.message : `${e.path}: ${e.message}`)).join('; '));
  if (import.meta.env.DEV && model.failures.length > 0) {
    const list = el(doc, 'ul', undefined, 'bones-problem-list');
    for (const f of model.failures) {
      const li = el(doc, 'li');
      li.append(el(doc, 'strong', f.appId));
      const errs = el(doc, 'ul');
      for (const e of f.errors) errs.append(el(doc, 'li', e.path === '' ? e.message : `${e.path}: ${e.message}`));
      li.append(errs);
      list.append(li);
    }
    sheet.setSections([{ heading: PRODUCT_NAME, body: [model.notice] }, { heading: 'Apps that could not be loaded', body: [list] }]);
  }

  hub.append(header, main, controls, bubble.element, about, sheet.element);
  root.append(scene.root, hub);

  // Every slot at its rectangle of the pure layout, so the screen fits and never scrolls (Look bar).
  const win = doc.defaultView;
  const size = (): { w: number; h: number } => ({ w: win && win.innerWidth > 0 ? win.innerWidth : 1280, h: win && win.innerHeight > 0 ? win.innerHeight : 720 });
  const place = (e: HTMLElement, r: Rect): void => {
    e.style.left = `${r.x}px`;
    e.style.top = `${r.y}px`;
    e.style.width = `${r.w}px`;
    e.style.height = `${r.h}px`;
  };
  let layout: HubLayout = hubLayout(size().w, size().h, Math.max(1, model.apps.length));
  const relayout = (): void => {
    const { w: vw, h: vh } = size();
    layout = hubLayout(vw, vh, Math.max(1, model.apps.length));
    place(header, layout.bar);
    place(title, layout.title);
    place(line, layout.line);
    place(teacher, layout.teacher);
    bones.setBox(layout.teacher);
    doorEls.forEach((d, i) => {
      const r = layout.doors[i];
      if (r) place(d, r);
    });
    place(about, layout.about);
    bubble.place(bubbleRect(vw, vh, layout.wide, layout.teacher, layout.doors[0] ?? null, layout.about));
    bell.place(bellPlace(vw, vh));
  };
  /** Where the bell button goes: on the drawn bell, or (a phone, where the schoolhouse is cropped off screen) at the left end of the bottom strip. */
  function bellPlace(vw: number, vh: number): { x: number; y: number } {
    const at = sliceToScreen(bellCentre(), vw, vh);
    const onScreen = layout.wide && at.x >= 22 && at.x <= vw - 22 && at.y >= 22 && at.y <= vh - 22;
    return onScreen ? at : { x: 16 + 22, y: layout.about.y + layout.about.h / 2 };
  }
  relayout();

  // Ghosts (Req 4): the Hub's own, over everything, kept off the top bar, the title, Bones, the bubble, the doors, the bell and the About link.
  const ghosts = createGhostField({ doc, random, gate, count: LOOK_HOME_GHOSTS, seed: 1, onPop: () => sound.play('pop') });
  root.append(ghosts.element);
  const refresh = (): void => {
    relayout();
    ghosts.setBounds({ x: 0, y: 0, w: size().w, h: size().h });
    const full = { x: 0, y: 0, w: size().w, h: size().h };
    ghosts.setKeepOut([layout.bar, layout.title, layout.line, layout.teacher, bubbleKeepOut(bubbleRect(size().w, size().h, layout.wide, layout.teacher, layout.doors[0] ?? null, layout.about)), bell.rect(), ...layout.doors.map((d) => doorGroupRect(d, layout.wide)), layout.about, ...(sheet.isOpen() ? [full] : [])]);
  };
  refresh();
  win?.addEventListener('resize', refresh);

  // The Motion control in the top bar follows the page-wide setting.
  const unsubMotion = opts.motion ? opts.motion.subscribe(() => bar.add([motionBarControl(opts.motion as MotionStore)])) : (): void => undefined;

  // One loop (Req 11.2): parallax, Bones' head and eyes, and the ghosts' flee all run in it. It runs only while the gate allows and frames are supplied.
  const still = layerOffsets(null, { w: 1, h: 1 }, false);
  let offsets: readonly Point[] = still;
  const shiftScene = (o: readonly Point[]): void => {
    applyParallax(scene.layers, o);
    // The bell button follows the schoolhouse layer, so it stays on the drawn bell.
    applyParallax([bell.element], [o[3] ?? still[3] ?? { x: 0, y: 0 }]);
  };
  const frames = opts.frames;
  const loop = frames
    ? createHomeLoop({
        raf: (cb) => frames.requestAnimationFrame(cb),
        caf: (id) => frames.cancelAnimationFrame(id),
        now: () => win?.performance?.now() ?? Date.now(),
        gate,
        onFrame: (dt, pointer) => {
          offsets = easeOffsets(offsets, layerOffsets(pointer, size(), true), dt);
          shiftScene(offsets);
          bones.update(pointer);
          ghosts.step(dt, pointer);
        },
        // The frame rate stayed under 20 fps for 2 s: ambient motion goes off (Req 11.5). The Hub stays complete and usable, as with Motion off.
        onSlow: () => gate.setSlow(true),
      })
    : null;
  const onMove = (e: PointerEvent): void => loop?.setPointer({ x: e.clientX, y: e.clientY });
  const onLeave = (): void => loop?.setPointer(null);
  const offGate = gate.subscribe((allowed) => {
    if (allowed) return;
    offsets = still;
    shiftScene(still);
  });
  if (loop) {
    win?.addEventListener('pointermove', onMove);
    doc.documentElement.addEventListener('pointerleave', onLeave);
    loop.start();
  }
  if (!gate.allowed()) shiftScene(still);

  // The Home root says whether motion is allowed, for the stylesheet and for tests (Req 9.2).
  applyGate(root, gate.allowed());
  const offRoot = gate.subscribe((allowed) => applyGate(root, allowed));

  // Hidden tab (Req 11.3): the loop has already stopped with the gate; the CSS animations are paused and the sound is suspended. Visible again: all three come back.
  const onVisibility = (): void => {
    const hidden = doc.visibilityState === 'hidden';
    root.classList.toggle('bones-home-paused', hidden);
    if (hidden) sound.suspend();
    else sound.resume();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  onVisibility();

  // The sound gate (Req 7.2): the first click or key of the visit. The listeners go in the capture phase so the gate is open before any button's own handler.
  const openSoundGate = (): void => {
    doc.removeEventListener('pointerdown', openSoundGate, true);
    doc.removeEventListener('keydown', openSoundGate, true);
    sound.openGate();
  };
  doc.addEventListener('pointerdown', openSoundGate, true);
  doc.addEventListener('keydown', openSoundGate, true);

  // The arrival (Req 6): once per visit, only with motion. The title letters drop in, Bones climbs out of the ground, the lanterns light, in about 1.5 s.
  // The final state is the normal one, so without motion nothing is staged and nothing waits.
  const arrivalTimers: ReturnType<typeof setTimeout>[] = [];
  const lanterns = [...grid.querySelectorAll<HTMLElement>('.bones-door-lantern')];
  const finishArrival = (): void => {
    arrivalTimers.forEach((t) => clearTimeout(t));
    arrivalTimers.length = 0;
    delete hub.dataset['arrival'];
    lanterns.forEach((l) => (l.dataset['lit'] = 'true'));
  };
  let storage: ArrivalStorage;
  try {
    storage = opts.storage ?? (win ? win.sessionStorage : { getItem: () => '1', setItem: () => undefined });
  } catch {
    // Storage is blocked: count the arrival as seen.
    storage = { getItem: () => '1', setItem: () => undefined };
  }
  if (shouldArrive(storage, gate.allowed())) {
    hub.dataset['arrival'] = 'running';
    lanterns.forEach((l) => (l.dataset['lit'] = 'false'));
    for (const step of ARRIVAL_STEPS) {
      if (step.what === 'lanterns') arrivalTimers.push(setTimeout(() => void (lanterns[step.index] && (lanterns[step.index]!.dataset['lit'] = 'true')), step.at));
    }
    arrivalTimers.push(setTimeout(finishArrival, arrivalEndMs(ARRIVAL_STEPS)));
  }
  const offArrival = gate.subscribe((allowed) => {
    if (!allowed) finishArrival();
  });

  title.focus();
  return {
    destroy: () => {
      doc.removeEventListener('pointerdown', openSoundGate, true);
      doc.removeEventListener('keydown', openSoundGate, true);
      doc.removeEventListener('visibilitychange', onVisibility);
      finishArrival();
      offArrival();
      offRoot();
      delete root.dataset['motion'];
      root.classList.remove('bones-home-paused');
      sound.destroy();
      win?.removeEventListener('resize', refresh);
      win?.removeEventListener('pointermove', onMove);
      doc.documentElement.removeEventListener('pointerleave', onLeave);
      loop?.stop();
      offGate();
      unsubMotion();
      gate.destroy();
      bones.destroy();
      doors.forEach((d) => d.destroy());
      walk.destroy();
      bell.destroy();
      ghosts.destroy();
      sheet.destroy();
    },
  };
}

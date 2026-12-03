import { bitmapFromMarkup, showBitmap, stillImageButtons } from '../../../skeleton/index';
import { closeCutter, cutSticker } from '../cutout/sticker';
import type { StillImageButtons, StillImageChoice } from '../../../skeleton/index';
import type { FallbackReason, StickerResult, TapPoint } from '../cutout/types';
import { SAMPLE_SCENES, SCENE_HEIGHT, SCENE_WIDTH, sceneTaps } from '../scenes/index';
import type { SampleScene } from '../scenes/index';
import { SETUP_STYLE } from './style';
import { setupLayout } from '../play/layout';
import { addTap, arrowDirection, currentRole, isComplete, moveCrosshair, promptFor, redoPromptFor, replaceAt, roleLabel, ROLES, tapAgainLabel, tapFromClick, undoLast } from './steps';
import type { Role } from './steps';

/** The finished setup: the photo, the three taps and the three stickers, in hero, monster, treasure order. */
export interface SetupResult {
  readonly photo: ImageBitmap;
  readonly taps: readonly TapPoint[];
  readonly stickers: readonly StickerResult[];
}

export interface SetupDeps {
  /** Cuts one sticker. Defaults to the skeleton's `cutSticker`. */
  readonly cut?: (image: ImageBitmap, tap: TapPoint) => Promise<StickerResult>;
  /** Passed to the picture chooser (tests use it to avoid the real decoder). */
  readonly pickerDeps?: Parameters<typeof stillImageButtons>[2];
  /** The scenes offered first. Defaults to the three sample scenes. */
  readonly scenes?: readonly SampleScene[];
  /** Draws a scene into a bitmap. Defaults to the skeleton's `bitmapFromMarkup`; tests replace it. */
  readonly loadScene?: (scene: SampleScene) => Promise<ImageBitmap>;
  /** Called when the third sticker is ready, and again each time "Tap again" replaces a sticker while all three exist. */
  readonly onComplete?: (result: SetupResult) => void;
  /** Called when a picture (own photo or scene) has been chosen and the tap step begins. */
  readonly onPicture?: () => void;
  /**
   * Called whenever the tray changes: how many stickers exist, and whether a cut or a "Tap again" is still waiting. The flow uses it to
   * enable its Play button only when all three are ready and nothing is pending.
   */
  readonly onProgress?: (progress: SetupProgress) => void;
  /** False leaves out the setup's own Tools button and its Undo (the lesson has one Tools tray, and each sticker has "Tap again"). Absent: shown. */
  readonly tools?: boolean;
}

export interface SetupProgress {
  readonly stickers: number;
  /** True while a cut runs or a "Tap again" waits for its tap. */
  readonly waiting: boolean;
}

export interface SetupScreen {
  /** Starts the three-tap step with a picture the screen did not choose itself. */
  usePhoto(choice: StillImageChoice): void;
  /** Starts with a sample scene and cuts its three default taps one after the other. Resolves when that is finished or stopped. */
  useScene(scene: SampleScene): Promise<void>;
  /** Fits the setup into a room of `width` by `height` CSS pixels (from `setupLayout`): nothing is cut and nothing scrolls on a wide room. */
  layout(width: number, height: number): void;
  destroy(): void;
}

export const PRIVACY_TEXT = 'Your photo stays on this device. It is never uploaded.';
export const CHOOSE_TEXT = 'Pick a scene to play right away, or use your own photo and tap a hero, a monster and a treasure in it.';
/** The title of the own-photo card, beside the three scene cards (photo-run-polish Req 12.1). */
export const OWN_PHOTO_TITLE = 'Use your own photo';

/** Why a rounded crop was used, in words, for every fallback reason. Exported so a test can check each one. */
export const REASON_TEXT: Readonly<Record<FallbackReason, string>> = {
  failure: 'the automatic cut did not work',
  tiny: 'the automatic cut was too small',
  whole_photo: 'the automatic cut was nearly the whole photo',
  too_big: 'the cut-out covered too much of the photo',
  ragged: 'the cut-out was too ragged',
};

/** The visible text beside a disabled "Tap again" button while a cut runs (Req 11.4). */
export const TAP_AGAIN_BUSY_TEXT = 'Cutting…';
/** The visible text of each slot's redo button (Req 11.1). Its accessible name adds the role. */
export const TAP_AGAIN_TEXT = 'Tap again';

/** The note under a sticker, in words (Req 2.4): colour is never the only signal. */
export function stickerNote(role: Role, record: StickerResult['record']): string {
  return record.usedFallback ? `${roleLabel(role)}: rounded crop used (${record.reason ? REASON_TEXT[record.reason] : 'automatic cut not used'})` : `${roleLabel(role)}: cut out`;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The setup screen (Req 2.3, 2.4, 2.7): choose a picture, then place three taps (hero, monster, treasure). Each tap is cut out
 * as a sticker and shown in a tray with a note in words. Taps work by pointer or by keyboard (arrow keys move a crosshair,
 * Enter or Space places it). Each sticker has a "Tap again" button that redoes only that one; Escape keeps the old one. Undo, in the
 * Tools tray, removes the last sticker. Leaving the screen releases the cutter and the bitmaps.
 */
export function mountSetup(doc: Document, root: HTMLElement, deps: SetupDeps = {}): SetupScreen {
  const cut = deps.cut ?? ((image: ImageBitmap, tap: TapPoint) => cutSticker(image, tap));
  let photo: ImageBitmap | null = null;
  let taps: readonly TapPoint[] = [];
  let stickers: StickerResult[] = [];
  let busy = false;
  let generation = 0;
  let cross: TapPoint = { x: 0.5, y: 0.5 };
  let destroyed = false;
  /** The room the setup was last fitted into, so a new photo (with its own shape) is fitted again. */
  let lastSize: { readonly w: number; readonly h: number } | null = null;
  let relayout: () => void = () => undefined;
  /** The slot waiting for a new tap ("Tap again"), or null. The other slots stay exactly as they are. */
  let redo: number | null = null;

  const section = el(doc, 'section', 'run-setup');
  section.setAttribute('aria-label', 'Photo Run setup');
  section.append(el(doc, 'style', undefined, SETUP_STYLE));
  section.append(el(doc, 'h1', undefined, 'Choose your picture'));

  const bubble = el(doc, 'p', 'bubble', CHOOSE_TEXT);
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  section.append(bubble);

  const picker: StillImageButtons = stillImageButtons(doc, (choice) => usePhoto(choice), deps.pickerDeps);
  const scenes = deps.scenes ?? SAMPLE_SCENES;
  const loadScene = deps.loadScene ?? ((scene: SampleScene) => bitmapFromMarkup(doc, scene.svg, SCENE_WIDTH, SCENE_HEIGHT));

  // The choose step: the three sample scenes, then a fourth card of the same size, "Use your own photo" (Req 2.6, photo-run-polish 12.1).
  const choose = el(doc, 'div', 'choose');
  const sceneHeading = el(doc, 'h2', undefined, 'Pick a scene or use your own photo');
  const sceneList = el(doc, 'ul', 'scenes');
  for (const scene of scenes) {
    const li = el(doc, 'li');
    const b = el(doc, 'button', 'scene-button');
    b.type = 'button';
    const thumb = doc.createElement('img');
    thumb.alt = '';
    thumb.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(scene.svg)}`;
    b.append(thumb, el(doc, 'span', undefined, scene.title));
    b.setAttribute('aria-describedby', `scene-desc-${scene.id}`);
    const d = el(doc, 'span', 'scene-desc', scene.description);
    d.id = `scene-desc-${scene.id}`;
    b.addEventListener('click', () => void useScene(scene));
    li.append(b, d);
    sceneList.append(li);
  }
  const own = el(doc, 'li', 'own-photo');
  own.setAttribute('role', 'group');
  own.setAttribute('aria-labelledby', 'run-setup-own-title');
  const ownTitle = el(doc, 'span', 'own-title', OWN_PHOTO_TITLE);
  ownTitle.id = 'run-setup-own-title';
  own.append(ownTitle, picker.element, el(doc, 'p', 'privacy', PRIVACY_TEXT));
  sceneList.append(own);
  choose.append(sceneHeading, sceneList);
  const stageHost = el(doc, 'div');
  const tray = el(doc, 'ul', 'tray');
  tray.setAttribute('aria-label', 'Your stickers');
  const srPos = el(doc, 'p', 'sr-only');
  srPos.setAttribute('role', 'status');
  srPos.setAttribute('aria-live', 'polite');

  // Tools tray: collapsed by default, Esc closes it and returns focus (theme.md, progressive disclosure).
  const toolsToggle = el(doc, 'button', undefined, 'Tools');
  toolsToggle.type = 'button';
  toolsToggle.id = 'run-setup-tools-toggle';
  toolsToggle.setAttribute('aria-expanded', 'false');
  toolsToggle.setAttribute('aria-controls', 'run-setup-tools');
  const toolsPanel = el(doc, 'div', 'tools-panel');
  toolsPanel.id = 'run-setup-tools';
  toolsPanel.hidden = true;
  const undo = el(doc, 'button', undefined, 'Undo last tap');
  undo.type = 'button';
  const undoWhy = el(doc, 'p', 'privacy');
  undoWhy.id = 'run-setup-undo-why';
  undo.setAttribute('aria-describedby', undoWhy.id);
  toolsPanel.append(undo, undoWhy);
  const setTools = (open: boolean): void => {
    toolsPanel.hidden = !open;
    toolsToggle.setAttribute('aria-expanded', String(open));
  };
  toolsToggle.addEventListener('click', () => setTools(toolsToggle.getAttribute('aria-expanded') !== 'true'));
  toolsPanel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setTools(false);
      toolsToggle.focus();
    }
  });

  // The photo and its sticker tray side by side on a wide room (stacked on a narrow one).
  const tapRow = el(doc, 'div', 'tap-row');
  tapRow.append(stageHost, tray);
  section.append(choose, tapRow, srPos, ...(deps.tools === false ? [] : [toolsToggle, toolsPanel]));
  root.replaceChildren(section);

  let stage: HTMLElement | null = null;
  let crossEl: HTMLElement | null = null;
  let photoEl: HTMLElement | null = null;

  const say = (text: string): void => {
    bubble.textContent = text;
  };

  const refresh = (): void => {
    deps.onProgress?.({ stickers: stickers.length, waiting: busy || redo !== null });
    undo.disabled = busy || taps.length === 0;
    undoWhy.textContent = busy ? 'Wait for the cut to finish.' : taps.length === 0 ? 'Nothing to undo yet.' : '';
    tray.replaceChildren(
      ...stickers.map((s, i) => {
        const role = currentRoleAt(i);
        const li = el(doc, 'li');
        if (redo === i) li.className = 'redo';
        const again = el(doc, 'button', 'tap-again', TAP_AGAIN_TEXT);
        again.type = 'button';
        again.dataset['role'] = role;
        again.setAttribute('aria-label', tapAgainLabel(role));
        again.disabled = busy;
        const why = el(doc, 'p', 'privacy', busy ? TAP_AGAIN_BUSY_TEXT : '');
        why.id = `run-setup-again-why-${role}`;
        again.setAttribute('aria-describedby', why.id);
        again.addEventListener('click', () => startRedo(i));
        li.append(showBitmap(doc, s.sticker, `${roleLabel(role)} sticker`), el(doc, 'span', undefined, stickerNote(role, s.record)), again, why);
        return li;
      }),
    );
    if (stage) stage.setAttribute('aria-disabled', String((isComplete(taps) && redo === null) || busy));
  };
  const currentRoleAt = (i: number): Role => ROLES[i] ?? 'treasure';

  const moveCross = (next: TapPoint): void => {
    cross = next;
    if (crossEl) {
      crossEl.style.left = `${cross.x * 100}%`;
      crossEl.style.top = `${cross.y * 100}%`;
    }
    srPos.textContent = `Crosshair ${pct(cross.x)} across, ${pct(cross.y)} down.`;
  };

  /** Asks for one new tap for slot `i` only (Req 11.2, 11.3). */
  const startRedo = (i: number): void => {
    if (busy || destroyed || i < 0 || i >= stickers.length) return;
    redo = i;
    refresh();
    say(redoPromptFor(currentRoleAt(i)));
    stage?.focus();
  };

  /** Escape: keep the old sticker and tap (Req 11.3). Focus goes back to that slot's button. */
  const cancelRedo = (): void => {
    if (redo === null) return;
    const role = currentRoleAt(redo);
    redo = null;
    refresh();
    say(isComplete(taps) ? promptFor(null) : promptFor(currentRole(taps)));
    (tray.querySelector(`button.tap-again[data-role="${role}"]`) as HTMLButtonElement | null)?.focus();
  };

  /** A new tap for the slot being redone: the same cut, clean-up and verdict as the first tap; only that slot changes. */
  const replace = async (index: number, tap: TapPoint): Promise<void> => {
    if (busy || !photo) return;
    const role = currentRoleAt(index);
    busy = true;
    const mine = generation;
    const image = photo;
    say(`Cutting out your ${roleLabel(role).toLowerCase()} again. One moment.`);
    refresh();
    try {
      const result = await cut(image, tap);
      result.mask?.close();
      result.cleanedMask?.close();
      if (mine !== generation || destroyed || redo !== index) {
        result.sticker.close();
        return;
      }
      stickers[index]?.sticker.close();
      stickers = [...replaceAt(stickers, index, result)];
      taps = replaceAt(taps, index, tap);
      redo = null;
      busy = false;
      refresh();
      say(`${stickerNote(role, result.record)}. ${isComplete(taps) ? promptFor(null) : promptFor(currentRole(taps))}`);
      if (isComplete(taps)) deps.onComplete?.({ photo: image, taps, stickers });
    } catch {
      if (mine !== generation || destroyed) return;
      busy = false;
      refresh();
      say(`I couldn't cut that out. ${redoPromptFor(role)}`);
    }
  };

  const place = async (tap: TapPoint): Promise<void> => {
    if (redo !== null) {
      await replace(redo, tap);
      return;
    }
    const role = currentRole(taps);
    if (busy || !photo || role === null) return;
    busy = true;
    const mine = generation;
    const image = photo;
    say(`Cutting out your ${roleLabel(role).toLowerCase()}. One moment.`);
    refresh();
    try {
      const result = await cut(image, tap);
      result.cleanedMask?.close();
      if (mine !== generation || destroyed) {
        result.sticker.close();
        result.mask?.close();
        return;
      }
      result.mask?.close();
      taps = addTap(taps, tap);
      stickers = [...stickers, result];
      busy = false;
      refresh();
      say(isComplete(taps) ? `${promptFor(null)} ${stickerNote(role, result.record)}.` : `${stickerNote(role, result.record)}. ${promptFor(currentRole(taps))}`);
      if (isComplete(taps)) deps.onComplete?.({ photo: image, taps, stickers });
    } catch {
      if (mine !== generation || destroyed) return;
      busy = false;
      refresh();
      say(`I couldn't cut that out. ${promptFor(role)}`);
    }
  };

  function usePhoto(choice: StillImageChoice): void {
    if (destroyed) return;
    generation++;
    photo?.close();
    for (const s of stickers) s.sticker.close();
    photo = choice.bitmap;
    taps = [];
    stickers = [];
    busy = false;
    redo = null;
    cross = { x: 0.5, y: 0.5 };
    choose.hidden = true;
    stage = el(doc, 'div', 'stage');
    stage.tabIndex = 0;
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', 'Your photo. Click or tap it to place a point, or use the arrow keys to move the crosshair and press Enter to place it.');
    photoEl = showBitmap(doc, photo, 'Your photo');
    crossEl = el(doc, 'div', 'cross');
    crossEl.setAttribute('aria-hidden', 'true');
    crossEl.append(el(doc, 'span', undefined, 'Crosshair'));
    stage.append(photoEl, crossEl);
    stage.addEventListener('click', (e) => {
      if (!photoEl) return;
      const tap = tapFromClick(e.clientX, e.clientY, photoEl.getBoundingClientRect());
      if (tap) void place(tap);
    });
    stage.addEventListener('keydown', (e) => {
      const dir = arrowDirection(e.key);
      if (dir) {
        e.preventDefault();
        stage?.classList.add('keyboard');
        moveCross(moveCrosshair(cross, dir, e.shiftKey));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void place(cross);
      } else if (e.key === 'Escape' && redo !== null && !busy) {
        e.preventDefault();
        cancelRedo();
      }
    });
    stageHost.replaceChildren(stage);
    relayout();
    deps.onPicture?.();
    moveCross(cross);
    srPos.textContent = '';
    say(promptFor(currentRole(taps)));
    refresh();
    stage.focus();
  }

  async function useScene(scene: SampleScene): Promise<void> {
    if (destroyed) return;
    say(`Getting ${scene.title} ready.`);
    let bitmap: ImageBitmap;
    try {
      bitmap = await loadScene(scene);
    } catch {
      say("I couldn't open that scene. Please try another one.");
      return;
    }
    if (destroyed) {
      bitmap.close();
      return;
    }
    usePhoto({ source: 'file', bitmap });
    const mine = generation;
    for (const tap of sceneTaps(scene)) {
      const before = taps.length;
      await place(tap);
      // Stop when the cut failed (the step did not move on), or the learner left or restarted.
      if (mine !== generation || destroyed || taps.length === before) return;
    }
  }

  // Escape anywhere in the setup (not only on the photo) keeps the old sticker while a "Tap again" waits.
  section.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && redo !== null && !busy && e.target !== stage) {
      e.preventDefault();
      cancelRedo();
    }
  });

  undo.addEventListener('click', () => {
    if (busy || taps.length === 0) return;
    redo = null;
    taps = undoLast(taps);
    const removed = stickers[stickers.length - 1];
    stickers = stickers.slice(0, -1);
    removed?.sticker.close();
    refresh();
    say(promptFor(currentRole(taps)));
    stage?.focus();
  });

  refresh();

  const screen: SetupScreen = {
    usePhoto,
    useScene,
    layout(width, height) {
      lastSize = { w: width, h: height };
      const l = setupLayout(width, height, photo && photo.height > 0 ? photo.width / photo.height : SCENE_WIDTH / SCENE_HEIGHT);
      section.classList.add('fit');
      section.classList.toggle('compact', l.compact);
      section.style.setProperty('--run-setup-h', `${l.setupH}px`);
      section.style.setProperty('--run-photo-w', `${l.photo.w}px`);
      section.style.setProperty('--run-photo-h', `${l.photo.h}px`);
      section.style.setProperty('--run-tray-w', `${l.trayW}px`);
      section.style.setProperty('--run-thumb-h', `${l.thumbH}px`);
    },
    destroy: () => {
      destroyed = true;
      generation++;
      photo?.close();
      for (const s of stickers) s.sticker.close();
      photo = null;
      stickers = [];
      closeCutter();
      root.replaceChildren();
    },
  };
  relayout = () => {
    if (lastSize) screen.layout(lastSize.w, lastSize.h);
  };
  return screen;
}

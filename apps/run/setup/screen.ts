import { closeCutter, cutSticker, showBitmap, stillImageButtons } from '../../../skeleton/index';
import type { FallbackReason, StickerResult, StillImageButtons, StillImageChoice, TapPoint } from '../../../skeleton/index';
import { SETUP_STYLE } from './style';
import { addTap, arrowDirection, currentRole, isComplete, moveCrosshair, promptFor, roleLabel, ROLES, tapFromClick, undoLast } from './steps';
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
  /** Called once when the third sticker is ready. */
  readonly onComplete?: (result: SetupResult) => void;
}

export interface SetupScreen {
  /** Starts the three-tap step with a picture the screen did not choose itself (for example a sample scene). */
  usePhoto(choice: StillImageChoice): void;
  destroy(): void;
}

export const PRIVACY_TEXT = 'Your photo stays on this device. It is never uploaded.';
export const CHOOSE_TEXT = 'Take a photo or upload one. Then tap a hero, a monster and a treasure in it.';

const REASON_TEXT: Readonly<Record<FallbackReason, string>> = {
  failure: 'the automatic cut did not work',
  tiny: 'the automatic cut was too small',
  whole_photo: 'the automatic cut was nearly the whole photo',
};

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
 * Enter or Space places it). Undo, in the Tools tray, removes the last sticker. Leaving the screen releases the cutter and the bitmaps.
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

  const section = el(doc, 'section', 'run-setup');
  section.setAttribute('aria-label', 'Photo Run setup');
  section.append(el(doc, 'style', undefined, SETUP_STYLE));
  section.append(el(doc, 'h1', undefined, 'Choose your picture'));
  section.append(el(doc, 'p', 'privacy', PRIVACY_TEXT));

  const bubble = el(doc, 'p', 'bubble', CHOOSE_TEXT);
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  section.append(bubble);

  const picker: StillImageButtons = stillImageButtons(doc, (choice) => usePhoto(choice), deps.pickerDeps);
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

  section.append(picker.element, stageHost, srPos, tray, toolsToggle, toolsPanel);
  root.replaceChildren(section);

  let stage: HTMLElement | null = null;
  let crossEl: HTMLElement | null = null;
  let photoEl: HTMLElement | null = null;

  const say = (text: string): void => {
    bubble.textContent = text;
  };

  const refresh = (): void => {
    undo.disabled = busy || taps.length === 0;
    undoWhy.textContent = busy ? 'Wait for the cut to finish.' : taps.length === 0 ? 'Nothing to undo yet.' : '';
    tray.replaceChildren(
      ...stickers.map((s, i) => {
        const role = currentRoleAt(i);
        const li = el(doc, 'li');
        li.append(showBitmap(doc, s.sticker, `${roleLabel(role)} sticker`), el(doc, 'span', undefined, stickerNote(role, s.record)));
        return li;
      }),
    );
    if (stage) stage.setAttribute('aria-disabled', String(isComplete(taps) || busy));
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

  const place = async (tap: TapPoint): Promise<void> => {
    const role = currentRole(taps);
    if (busy || !photo || role === null) return;
    busy = true;
    const mine = generation;
    const image = photo;
    say(`Cutting out your ${roleLabel(role).toLowerCase()}. One moment.`);
    refresh();
    try {
      const result = await cut(image, tap);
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
    cross = { x: 0.5, y: 0.5 };
    picker.element.hidden = true;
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
      }
    });
    stageHost.replaceChildren(stage);
    moveCross(cross);
    srPos.textContent = '';
    say(promptFor(currentRole(taps)));
    refresh();
    stage.focus();
  }

  undo.addEventListener('click', () => {
    if (busy || taps.length === 0) return;
    taps = undoLast(taps);
    const removed = stickers[stickers.length - 1];
    stickers = stickers.slice(0, -1);
    removed?.sticker.close();
    refresh();
    say(promptFor(currentRole(taps)));
    stage?.focus();
  });

  refresh();

  return {
    usePhoto,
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
}

import type { DemoControls } from '../player/controls';
import { renderPlayerControls, SPEED_CHOICES, type PlayerControls } from '../player/controls';
import type { SessionController, SessionView } from './controller';

export interface LessonControlsModel {
  readonly retry: { readonly label: string; readonly enabled: boolean };
  readonly undo: { readonly label: string; readonly enabled: boolean };
  readonly redo: { readonly label: string; readonly enabled: boolean };
  /** "Nothing to undo", "Nothing to redo", or empty. */
  readonly notice: string;
  /**
   * The recording demonstration (Bones replaying a recording, with slow motion). Never available since lean-skeleton task 3.3 removed
   * recordings; the speed choices stay for the generated `demo` steps.
   */
  readonly demo: { readonly available: boolean; readonly speeds: readonly { readonly value: number; readonly label: string }[] };
}

/**
 * What the lesson controls show for a session view (pure). Undo and redo stay available even with
 * empty history, because pressing them says "Nothing to undo" or "Nothing to redo" (Req 18.3, 18.7).
 */
export function lessonControlsModel(view: SessionView): LessonControlsModel {
  return {
    retry: { label: 'Retry', enabled: view.started && !view.paused },
    undo: { label: 'Undo', enabled: true },
    redo: { label: 'Redo', enabled: true },
    notice: view.notice ?? '',
    demo: { available: false, speeds: SPEED_CHOICES.map((value) => ({ value, label: `${value}×` })) },
  };
}

export interface LessonControlsDeps {
  readonly controller: SessionController;
  /**
   * The demonstration controls (play or pause, step, replay, speed) beside the lesson ones. Give it for every item that has a recording
   * that loaded. When the item has a recording but there is no Player, the controls say that the demonstration could not be loaded.
   */
  readonly player?: DemoControls;
}

export interface LessonControls {
  destroy(): void;
}

/**
 * Builds the lesson controls from native elements: Retry, Undo and Redo, with the Player controls when a Player is given
 * (Req 18.1, 18.5, 27.1). lean-skeleton removed Start (it only began a camera attempt) and the question box (only the voice relay
 * answered it). Every control is reachable by Tab, works with Enter and Space, shows the shared focus outline, and has a text label.
 * Buttons that are unavailable use `aria-disabled`, so they keep keyboard focus.
 */
export function renderLessonControls(doc: Document, root: HTMLElement, deps: LessonControlsDeps): LessonControls {
  const { controller } = deps;
  const group = doc.createElement('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Lesson controls');

  const button = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'bones-btn bones-btn--secondary';
    b.textContent = text;
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      onClick();
    });
    return b;
  };
  const retry = button('Retry', () => controller.retry());
  const undo = button('Undo', () => controller.undo());
  const redo = button('Redo', () => controller.redo());

  const notice = doc.createElement('p');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');

  const demoNote = doc.createElement('p');
  demoNote.setAttribute('role', 'status');
  group.className = 'bones-lesson-controls';
  group.append(retry, undo, redo, notice, demoNote);
  root.append(group);
  let playerControls: PlayerControls | null = null;
  if (deps.player) {
    const holder = doc.createElement('div');
    root.append(holder);
    playerControls = renderPlayerControls(doc, holder, deps.player);
  }

  const update = (): void => {
    const m = lessonControlsModel(controller.view());
    for (const [el, spec] of [[retry, m.retry], [undo, m.undo], [redo, m.redo]] as const) {
      el.textContent = spec.label;
      el.setAttribute('aria-disabled', String(!spec.enabled));
    }
    notice.textContent = m.notice;
    demoNote.textContent = m.demo.available && !deps.player ? 'The demonstration could not be loaded for this item.' : '';
  };
  const off = controller.subscribe(update);
  update();
  return {
    destroy() {
      off();
      playerControls?.destroy();
      group.remove();
    },
  };
}

import { askLabel } from '../coach/text';
import type { DemoControls } from '../player/player';
import { renderPlayerControls, SPEED_CHOICES, type PlayerControls } from '../player/controls';
import type { SessionController, SessionView } from './controller';

export interface LessonControlsModel {
  readonly start: { readonly label: string; readonly enabled: boolean };
  readonly retry: { readonly label: string; readonly enabled: boolean };
  readonly undo: { readonly label: string; readonly enabled: boolean };
  readonly redo: { readonly label: string; readonly enabled: boolean };
  /** Voice toggle: pressed means voice is on. The text carries the state, not colour alone. */
  readonly voice: { readonly label: string; readonly pressed: boolean };
  readonly question: { readonly label: string; readonly submitLabel: string };
  /** "Nothing to undo", "Nothing to redo", or empty. */
  readonly notice: string;
  /**
   * The demonstration (Bones replaying the recording, with slow motion). Available whenever the current item has a recording, in every
   * session state: before an attempt, after any result, and while Paused, because it needs neither the camera nor the gate
   * (hand-overlap-tracking, requirement 2.10). How well the item can be graded never changes it.
   */
  readonly demo: { readonly available: boolean; readonly speeds: readonly { readonly value: number; readonly label: string }[] };
}

/**
 * What the lesson controls show for a session view (pure). Undo and redo stay available even with
 * empty history, because pressing them says "Nothing to undo" or "Nothing to redo" (Req 18.3, 18.7).
 */
export function lessonControlsModel(view: SessionView, voiceOn: boolean, coachName = 'Bones'): LessonControlsModel {
  return {
    start: { label: view.attemptInProgress ? 'Attempt in progress' : 'Start', enabled: view.canStart },
    retry: { label: 'Retry', enabled: view.started && !view.paused },
    undo: { label: 'Undo', enabled: true },
    redo: { label: 'Redo', enabled: true },
    voice: { label: voiceOn ? 'Voice: on' : 'Voice: off', pressed: voiceOn },
    question: { label: askLabel(coachName), submitLabel: 'Ask' },
    notice: view.notice ?? '',
    demo: { available: view.currentItem?.recording !== undefined || (view.currentItem?.recordings?.length ?? 0) > 0, speeds: SPEED_CHOICES.map((value) => ({ value, label: `${value}×` })) },
  };
}

export interface LessonControlsDeps {
  readonly controller: SessionController;
  /**
   * The demonstration controls (play or pause, step, replay, speed) beside the lesson ones. Give it for every item that has a recording
   * that loaded. When the item has a recording but there is no Player, the controls say that the demonstration could not be loaded.
   */
  readonly player?: DemoControls;
  /** Called when the voice toggle is pressed. The caller changes the Voice_Coach and returns the new state. */
  readonly toggleVoice: () => boolean;
  readonly initialVoiceOn: boolean;
  /** What the coach is called in the question label. Defaults to `Bones`. */
  readonly coachName?: string;
  /** Show the voice toggle here (default). The lesson screen sets false because its Top_Bar holds the voice toggle. */
  readonly showVoice?: boolean;
}

export interface LessonControls {
  destroy(): void;
}

/**
 * Builds the lesson controls from native elements: Start, Retry, Undo, Redo, the voice toggle and
 * the text question box, with the Player controls when a Player is given (Req 18.1, 18.5, 20.4,
 * 20.9, 27.1). Every control is reachable by Tab, works with Enter and Space (the question box
 * submits with Enter), shows the shared focus outline, and has a text label. Buttons that are
 * unavailable use `aria-disabled`, so they keep keyboard focus.
 */
export function renderLessonControls(doc: Document, root: HTMLElement, deps: LessonControlsDeps): LessonControls {
  const { controller } = deps;
  let voiceOn = deps.initialVoiceOn;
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
  const start = button('Start', () => controller.startAttempt());
  const retry = button('Retry', () => controller.retry());
  const undo = button('Undo', () => controller.undo());
  const redo = button('Redo', () => controller.redo());
  const voice = button('Voice: on', () => {
    voiceOn = deps.toggleVoice();
    update();
  });

  const form = doc.createElement('form');
  const label = doc.createElement('label');
  label.textContent = `${askLabel(deps.coachName ?? 'Bones')} `;
  const input = doc.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.name = 'question';
  label.append(input);
  const ask = doc.createElement('button');
  ask.type = 'submit';
  ask.className = 'bones-btn bones-btn--secondary';
  ask.textContent = 'Ask';
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text.length === 0) return;
    controller.ask(text);
    input.value = '';
  });
  form.append(label, ask);

  const notice = doc.createElement('p');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');

  const demoNote = doc.createElement('p');
  demoNote.setAttribute('role', 'status');
  group.className = 'bones-lesson-controls';
  form.className = 'bones-ask';
  group.append(start, retry, undo, redo, ...(deps.showVoice === false ? [] : [voice]), form, notice, demoNote);
  root.append(group);
  let playerControls: PlayerControls | null = null;
  if (deps.player) {
    const holder = doc.createElement('div');
    root.append(holder);
    playerControls = renderPlayerControls(doc, holder, deps.player);
  }

  const update = (): void => {
    const m = lessonControlsModel(controller.view(), voiceOn);
    for (const [el, spec] of [[start, m.start], [retry, m.retry], [undo, m.undo], [redo, m.redo]] as const) {
      el.textContent = spec.label;
      el.setAttribute('aria-disabled', String(!spec.enabled));
    }
    voice.textContent = m.voice.label;
    voice.setAttribute('aria-pressed', String(m.voice.pressed));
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

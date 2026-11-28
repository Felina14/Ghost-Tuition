import { PAUSE_MESSAGE } from '../gate/gate';
import type { SlotOutcome } from '../slots/router';
import { STEP_NOTICE_TEXT } from '../session/steps';
import type { Stroke } from '../types/stroke';
import type { AttemptStore } from './attemptStore';

/** Shown when the attempt is too small or empty to judge (Req 4.9). */
export const WRITE_BIGGER_NOTICE = 'Please write a bit bigger';

export interface StrokeControlsModel {
  readonly done: { readonly label: string; readonly enabled: boolean };
  /** Clear and Undo are hidden when the Interpreter owns the accumulation (Req 4.3, 4.4; design.md, Decision 8). */
  readonly showEditing: boolean;
  readonly undo: { readonly label: string; readonly enabled: boolean };
  readonly clear: { readonly label: string; readonly enabled: boolean };
}

/**
 * Whether Clear and Undo-last-stroke are shown: not for an App that has an Interpreter and no stroke Checker.
 * Such an App collects its own strokes, so the buffer these controls act on would not be what it judges.
 */
export function showsEditing(app: { readonly hasInterpreter: boolean; readonly hasStrokeChecker: boolean }): boolean {
  return !(app.hasInterpreter && !app.hasStrokeChecker);
}

/** What the controls show for a buffer holding `strokeCount` strokes (pure, so it needs no DOM). */
export function strokeControlsModel(strokeCount: number, showEditing: boolean): StrokeControlsModel {
  return {
    done: { label: 'Done', enabled: true }, // always pressable: with nothing written it says "write a bit bigger"
    showEditing,
    undo: { label: 'Undo last stroke', enabled: strokeCount > 0 },
    clear: { label: 'Clear', enabled: strokeCount > 0 },
  };
}

/** What the caller reports back after a Done: the router's notice and why nothing was delivered. */
export type DoneResult = Pick<SlotOutcome, 'notice' | 'ignored'>;

export interface StrokeControlsDeps {
  readonly store: AttemptStore;
  /**
   * The learner pressed Done with this attempt. The caller delivers it through the slot router and returns the
   * outcome. The buffer is emptied only when the attempt was delivered; a notice or a paused gate keeps the
   * writing, so nothing is lost.
   */
  readonly onDone: (attempt: readonly Stroke[]) => DoneResult;
  readonly showEditing: boolean;
}

export interface StrokeControls {
  readonly element: HTMLElement;
  /** The current notice text, or an empty string. */
  notice(): string;
  destroy(): void;
}

/**
 * Done, Clear and Undo-last-stroke as native buttons with text labels (Req 4.5). They are reachable by Tab and work
 * with Enter and Space, and use the shared focus outline. A button that cannot act uses `aria-disabled`, so it keeps
 * keyboard focus. The notice has a text icon and a `role="status"` live region.
 */
export function renderStrokeControls(doc: Document, root: HTMLElement, deps: StrokeControlsDeps): StrokeControls {
  const group = doc.createElement('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Writing controls');

  const button = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      onClick();
    });
    return b;
  };

  const notice = doc.createElement('p');
  notice.setAttribute('role', 'status');
  let noticeText = '';
  const showNotice = (text: string, icon: string): void => {
    noticeText = text;
    notice.replaceChildren();
    if (text.length === 0) return;
    const i = doc.createElement('span');
    i.setAttribute('aria-hidden', 'true');
    i.textContent = `${icon} `;
    notice.append(i, doc.createTextNode(text));
  };

  const done = button('Done', () => {
    const attempt = deps.store.state().strokes;
    const result = deps.onDone(attempt);
    if (result.notice === 'write-bigger') showNotice(WRITE_BIGGER_NOTICE, '⤢');
    else if (result.notice === 'say-now' || result.notice === 'write-first') showNotice(STEP_NOTICE_TEXT[result.notice], '➜'); // not this step's input: nothing was judged, the writing is kept
    else if (result.ignored === 'gate') showNotice(PAUSE_MESSAGE, '⏸');
    else {
      showNotice('', '');
      deps.store.done(); // delivered (or nothing was listening): the next attempt starts empty
    }
  });
  const undo = button('Undo last stroke', () => {
    showNotice('', '');
    deps.store.undoLast();
  });
  const clear = button('Clear', () => {
    showNotice('', '');
    deps.store.clear();
  });

  const refresh = (): void => {
    const m = strokeControlsModel(deps.store.state().strokes.length, deps.showEditing);
    undo.hidden = clear.hidden = !m.showEditing;
    undo.setAttribute('aria-disabled', String(!m.undo.enabled));
    clear.setAttribute('aria-disabled', String(!m.clear.enabled));
    done.setAttribute('aria-disabled', String(!m.done.enabled));
  };
  let lastCount = deps.store.state().strokes.length;
  const unsubscribe = deps.store.subscribe(() => {
    const count = deps.store.state().strokes.length;
    if (count > lastCount) showNotice('', ''); // a new stroke means the learner moved on from the notice
    lastCount = count;
    refresh();
  });
  group.append(done, undo, clear, notice);
  refresh();
  root.append(group);

  return {
    element: group,
    notice: () => noticeText,
    destroy() {
      unsubscribe();
      group.remove();
    },
  };
}

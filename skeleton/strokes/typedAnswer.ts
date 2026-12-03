import { MAX_TRANSCRIPT_CHARS } from '../constants';
import { normaliseTranscript } from '../transcript/normalise';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { SlotOutcome } from '../slots/router';
import type { InputKind } from '../types/lesson';
import type { SpeechLanguage, Transcript } from '../types/transcript';

/** The language of a typed answer (Req 8.1). There is no speech input, so it is always this one. */
export const DEFAULT_TYPED_LANGUAGE: SpeechLanguage = 'en-US';

/** The typed-answer control is shown for an App that declares `touch` (Req 5.1, 8.1). */
export function showsTypedAnswer(inputs: readonly InputKind[] | undefined): boolean {
  return inputs !== undefined && inputs.includes('touch');
}

/**
 * Builds the Transcript for a typed answer, or null when nothing is left after normalisation (Req 8.2).
 * An empty typed answer is never delivered (Req 6.13).
 */
export function typedTranscript(text: string, language: SpeechLanguage, timestamp: number): Transcript | null {
  const clean = normaliseTranscript(text);
  return clean.length === 0 ? null : { text: clean, language, source: 'typed', timestamp };
}

export interface TypedAnswerDeps {
  readonly language: SpeechLanguage;
  readonly now: () => number;
  /**
   * Delivers a Transcript. The caller binds this to the slot router (`deliverTranscript`), the only way a
   * Transcript reaches an App's Checker or Interpreter (Req 5.3, 9.1). This control imports no judging code.
   */
  readonly deliver: (transcript: Transcript) => void | Partial<Pick<SlotOutcome, 'notice' | 'ignored'>>;
}

export interface TypedAnswer {
  readonly element: HTMLElement;
  destroy(): void;
}

/** A native form with a labelled text input and a submit button, so it works with the keyboard alone (Req 5.2, 8.6). */
export function renderTypedAnswer(doc: Document, root: HTMLElement, deps: TypedAnswerDeps): TypedAnswer {
  const form = doc.createElement('form');
  form.setAttribute('aria-label', 'Type your answer');
  const label = doc.createElement('label');
  label.textContent = 'Type your answer ';
  const input = doc.createElement('input');
  input.type = 'text';
  input.name = 'answer';
  input.autocomplete = 'off';
  // The same limit the Skeleton applies later, so the box never takes more than will be kept.
  input.maxLength = MAX_TRANSCRIPT_CHARS;
  label.append(input);
  const submit = doc.createElement('button');
  submit.type = 'submit';
  submit.textContent = 'Submit answer';
  const note = doc.createElement('p');
  note.setAttribute('role', 'status');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const transcript = typedTranscript(input.value, deps.language, deps.now());
    if (transcript === null) {
      note.textContent = 'Please type an answer first.';
      input.focus();
      return;
    }
    const outcome = deps.deliver(transcript);
    if (outcome && outcome.ignored === 'gate') {
      // Not judged while paused: keep what the learner typed so nothing is lost.
      note.textContent = PAUSE_MESSAGE;
      return;
    }
    note.textContent = '';
    input.value = '';
  });
  form.append(label, submit, note);
  root.append(form);
  return { element: form, destroy: () => form.remove() };
}

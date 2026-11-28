import { ignoresShortcutKey } from '../a11y/shortcutKey';
import { TALK_KEY } from '../constants';
import type { SpeechLanguage } from '../voice/events';
import type { AnswerPushToTalk } from './pushToTalkClient';
import type { PttState } from './pushToTalk';
import { MIC_DENIED_MESSAGE, MIC_UNSUPPORTED_MESSAGE } from './pushToTalk';

/** Language names shown to the learner, in text, with the code beside them (Req 6.4). */
export const LANGUAGE_NAMES: Readonly<Record<SpeechLanguage, string>> = {
  'en-IN': 'English (India)',
  'en-US': 'English (US)',
  'ta-IN': 'Tamil',
  'hi-IN': 'Hindi',
};

/** The option text for a language, for example "Tamil (ta-IN)". */
export const languageLabel = (code: SpeechLanguage): string => `${LANGUAGE_NAMES[code]} (${code})`;

export interface TalkControlModel {
  readonly label: 'Hold to talk' | 'Stop';
  /** A text icon that changes shape between recording and not. */
  readonly icon: string;
  readonly pressed: boolean;
  /** The button cannot start a capture now: the microphone is unusable, or a capture is already being worked out. */
  readonly disabled: boolean;
  /** What the status line says for this state, or an empty string. */
  readonly status: string;
  /** The language selector cannot change while a capture is in progress (Req 6.7). */
  readonly languageLocked: boolean;
}

/** What the control shows for a Push_To_Talk state (pure, so it needs no DOM). */
export function talkControlModel(state: PttState): TalkControlModel {
  const recording = state.phase === 'Recording';
  const waiting = state.phase === 'Waiting';
  const micOff = state.phase === 'Failed' && (state.failure === 'denied' || state.failure === 'unsupported');
  return {
    label: recording ? 'Stop' : 'Hold to talk',
    icon: recording ? '●' : '○',
    pressed: recording,
    disabled: micOff || waiting,
    status: recording ? 'Listening… let go when you are done.' : waiting ? 'Working out what you said…' : micOff ? (state.failure === 'denied' ? MIC_DENIED_MESSAGE : MIC_UNSUPPORTED_MESSAGE) : '',
    languageLocked: recording || waiting,
  };
}

export interface TalkControlDeps {
  readonly ptt: AnswerPushToTalk;
  /** The App's `speechLanguages`, in order. The first is the default. At least one. */
  readonly languages: readonly SpeechLanguage[];
  /** Why the microphone is needed, shown before the first permission prompt (Req 6.5). */
  readonly explanation: string;
}

export interface TalkControl {
  readonly element: HTMLElement;
  /** The language the next capture will use. */
  language(): SpeechLanguage;
  /** Selects a language from the App's list (ignored when it is not listed or a capture is in progress). The learner can still change it. */
  setLanguage(code: SpeechLanguage): void;
  destroy(): void;
}

/**
 * The push-to-talk control for spoken answers and its language selector (Req 6.1, 6.2, 6.4, 6.5, 6.8).
 *
 * - A native `select` lists only the App's languages, each as "Name (code)".
 * - A native button with `aria-pressed`, the text "Hold to talk" or "Stop" and an icon that changes shape. Pointer:
 *   hold to talk, let go to stop. Keyboard: Enter or Space on the focused button starts, and again stops (a click
 *   without a pointer). The key T, anywhere on the page except in a text field, works as hold to talk.
 * - Before the first use an explanation of why the microphone is needed is shown with Allow and Not now buttons;
 *   the browser asks only after Allow and a second press.
 * - A status line in words tells what is happening and what to do instead (type the answer).
 */
export function renderTalkControl(doc: Document, root: HTMLElement, deps: TalkControlDeps): TalkControl {
  const { ptt } = deps;
  const languages = deps.languages.length > 0 ? deps.languages : (['en-US'] as const);

  const wrap = doc.createElement('div');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Speak your answer');

  // Visible words say what this button is for, so it is not mistaken for the one that asks the coach a question.
  const purpose = doc.createElement('strong');
  purpose.textContent = 'Say your answer: ';
  const langLabel = doc.createElement('label');
  langLabel.textContent = 'Language ';
  const select = doc.createElement('select');
  select.name = 'answer-language';
  for (const code of languages) {
    const o = doc.createElement('option');
    o.value = code;
    o.textContent = languageLabel(code);
    select.append(o);
  }
  langLabel.append(select);

  const button = doc.createElement('button');
  button.type = 'button';
  const icon = doc.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  const label = doc.createElement('span');
  button.append(icon, doc.createTextNode(' '), label);

  const keyHint = doc.createElement('span');
  keyHint.textContent = ` (or hold ${TALK_KEY.toUpperCase()})`;

  const explain = doc.createElement('div');
  explain.hidden = true;
  explain.setAttribute('role', 'group');
  explain.setAttribute('aria-label', 'Why the microphone is needed');
  const explainText = doc.createElement('p');
  explainText.textContent = deps.explanation;
  const allow = doc.createElement('button');
  allow.type = 'button';
  allow.textContent = 'Allow microphone';
  const notNow = doc.createElement('button');
  notNow.type = 'button';
  notNow.textContent = 'Not now';
  explain.append(explainText, allow, notNow);

  const note = doc.createElement('p');
  note.setAttribute('role', 'status');
  wrap.append(purpose, langLabel, button, keyHint, explain, note);
  root.append(wrap);

  const selected = (): SpeechLanguage => (languages.find((l) => l === select.value) ?? languages[0]) as SpeechLanguage;
  let message = '';
  let heldByPointer = false;
  let heldByKey = false;
  let explaining = false;

  const refresh = (): void => {
    const s = ptt.state();
    const m = talkControlModel(s);
    icon.textContent = m.icon;
    label.textContent = m.label;
    button.setAttribute('aria-pressed', String(m.pressed));
    button.setAttribute('aria-disabled', String(m.disabled));
    select.disabled = m.languageLocked;
    const showExplain = s.phase === 'Explaining';
    explain.hidden = !showExplain;
    if (showExplain && !explaining) allow.focus();
    explaining = showExplain;
    note.textContent = m.status.length > 0 ? m.status : message;
  };

  const start = (): void => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    message = '';
    ptt.press(selected());
  };
  const stop = (): void => ptt.release();

  button.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // no text selection or context menu from a long press
    heldByPointer = true;
    start();
  });
  const letGo = (): void => {
    if (!heldByPointer) return;
    heldByPointer = false;
    stop();
  };
  button.addEventListener('pointerup', letGo);
  button.addEventListener('pointerleave', letGo);
  button.addEventListener('pointercancel', letGo);
  // A click without a pointer press (Enter or Space on the focused button) toggles: once to start, once to stop.
  button.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    if (ptt.state().phase === 'Recording') stop();
    else start();
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key.toLowerCase() !== TALK_KEY || e.repeat || ignoresShortcutKey(e)) return;
    const phase = ptt.state().phase;
    if (phase === 'Recording' || phase === 'Waiting' || phase === 'Explaining') return;
    heldByKey = true;
    start();
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.key.toLowerCase() !== TALK_KEY || !heldByKey) return;
    heldByKey = false;
    stop();
  };
  // A key released while the window is not focused sends no keyup: stop so the microphone never stays on.
  const onBlur = (): void => {
    if (!heldByKey) return;
    heldByKey = false;
    stop();
  };
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && !explain.hidden) {
      e.preventDefault();
      ptt.decline();
      button.focus();
    }
  };
  const win = doc.defaultView;
  doc.addEventListener('keydown', onKeyDown);
  doc.addEventListener('keyup', onKeyUp);
  doc.addEventListener('keydown', onEscape);
  win?.addEventListener('blur', onBlur);

  allow.addEventListener('click', () => {
    ptt.allow();
    button.focus();
  });
  notNow.addEventListener('click', () => {
    ptt.decline();
    button.focus();
  });

  const offState = ptt.subscribe(refresh);
  const offMessage = ptt.onMessage((text) => {
    message = text;
    refresh();
  });
  refresh();

  return {
    element: wrap,
    language: selected,
    setLanguage(code) {
      if (select.disabled || !languages.includes(code)) return;
      select.value = code;
    },
    destroy() {
      offState();
      offMessage();
      if (ptt.state().phase === 'Recording') ptt.release();
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('keyup', onKeyUp);
      doc.removeEventListener('keydown', onEscape);
      win?.removeEventListener('blur', onBlur);
      wrap.remove();
    },
  };
}

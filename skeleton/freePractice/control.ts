// The free-input control and the free-practice card (the free-input registration). Generic: the App gives the label and the hint; every other word here is the
// Skeleton's. It renders and reports only: asking, retrying and leaving go to the session controller, which never sends a free-practice result to the lesson.
// Built with createElement and text nodes only, never innerHTML, so the learner's text and the App's text are always data.
import { MAX_TRANSCRIPT_CHARS } from '../constants';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { FreeAskOutcome, FreeInputMessage, FreePracticeView } from '../types/freeInput';
import { button } from '../ui/components/button';
import { h } from '../ui/dom';
import { iconSvg, type AnyIconId } from '../ui/icons';

/** The Skeleton's own words for the control and the card. */
export const FREE_TEXT = {
  submit: 'Ask',
  empty: 'Please type something first.',
  demoPlaying: 'Wait until the demonstration has finished, or pause it, then ask.',
  notStarted: 'Start the lesson first, then ask.',
  unavailable: 'This lesson cannot practise that here.',
  practising: 'Watch the demonstration, then do it yourself.',
  correct: 'Correct!',
  uncertain: 'I could not tell. Nothing counted. Try again.',
  retry: 'Try again',
  leave: 'Back to the lesson',
  cardName: 'Free practice',
} as const;

export interface FreeInputControlDeps {
  /** The App's label for the control and the field, and its example text. */
  readonly label: string;
  readonly hint: string;
  /** A unique prefix for the ids that tie the toggle, the field and the texts together. */
  readonly idPrefix: string;
  ask(text: string): FreeAskOutcome;
  retry(): void;
  leave(): void;
  /** What the session shows now. */
  view(): { readonly free?: FreePracticeView | null; readonly freeMessage?: FreeInputMessage | null; readonly paused: boolean };
  /** True while a demonstration is playing: the field is then unavailable, with a reason. */
  demoPlaying(): boolean;
  /**
   * The one-line form of the Look bar screens: no toggle, the field is always there as a pill with its label as the placeholder, and the card, the
   * message and the reason go to `detail` (a tools tray row) instead of sitting under the pill. Absent: the disclosure form as before.
   */
  readonly inline?: { readonly detail: HTMLElement };
  /** Called with each message or reason the control would show, so a screen can say it in the speech bubble (inline form). */
  notify?(text: string): void;
}

export interface FreeInputControl {
  readonly element: HTMLElement;
  /** Brings the field, the message and the card in line with the session. Cheap; call it on every session or demonstration change. */
  update(): void;
  destroy(): void;
}

const STATUS_ICON: Readonly<Record<'practising' | 'correct' | 'mistake' | 'uncertain', AnyIconId>> = { practising: 'play', correct: 'check', mistake: 'warning', uncertain: 'hourglass' };

/** The card's status line for a pass: an icon and text for every state, so colour is never the only signal. */
export function passStatus(view: FreePracticeView): { readonly kind: 'practising' | 'correct' | 'mistake' | 'uncertain'; readonly text: string } {
  if (view.lastStatus === 'correct') return { kind: 'correct', text: view.lastText ?? FREE_TEXT.correct };
  if (view.lastStatus === 'mistake') return { kind: 'mistake', text: view.lastText ?? FREE_TEXT.retry };
  if (view.lastStatus === 'uncertain') return { kind: 'uncertain', text: view.lastText ?? FREE_TEXT.uncertain };
  return { kind: 'practising', text: FREE_TEXT.practising };
}

/** The reason the field is not available now, or null when it is. */
export function unavailableReason(outcome: FreeAskOutcome | 'demo', paused: boolean): string | null {
  if (outcome === 'demo') return FREE_TEXT.demoPlaying;
  if (outcome === 'gate') return paused ? PAUSE_MESSAGE : FREE_TEXT.notStarted;
  if (outcome === 'unavailable') return FREE_TEXT.unavailable;
  return null;
}

export function renderFreeInput(doc: Document, root: HTMLElement, deps: FreeInputControlDeps): FreeInputControl {
  const id = (s: string): string => `${deps.idPrefix}-${s}`;
  const section = h(doc, 'section', 'bones-free');
  section.setAttribute('aria-label', deps.label);

  // A disclosure, collapsed by default: the toggle names the control and says whether it is open with aria-expanded and its icon.
  const toggle = button(doc, { label: deps.label, variant: 'secondary', icon: 'plus' });
  toggle.classList.add('bones-free-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', id('body'));

  const body = h(doc, 'div', 'bones-free-body');
  body.id = id('body');
  body.hidden = true;
  const form = doc.createElement('form');
  form.className = 'bones-free-form';
  form.setAttribute('aria-label', deps.label);
  form.noValidate = true;
  const fieldLabel = doc.createElement('label');
  fieldLabel.className = 'bones-free-label';
  fieldLabel.htmlFor = id('field');
  fieldLabel.textContent = deps.label;
  const input = doc.createElement('input');
  input.type = 'text';
  input.id = id('field');
  input.name = 'free';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.maxLength = MAX_TRANSCRIPT_CHARS; // the Skeleton's limit for an answer; the App applies its own, stricter one in `resolve`
  const hint = h(doc, 'p', 'bones-free-hint', deps.hint);
  hint.id = id('hint');
  const reason = h(doc, 'p', 'bones-free-reason');
  reason.id = id('reason');
  reason.hidden = true;
  input.setAttribute('aria-describedby', `${hint.id} ${reason.id}`);
  const submit = button(doc, { label: FREE_TEXT.submit, variant: 'secondary' });
  submit.type = 'submit';
  submit.setAttribute('aria-describedby', reason.id);
  // The message from the free input (for example how to type it): a polite live region, text only.
  const message = h(doc, 'p', 'bones-free-message');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const inline = deps.inline !== undefined;
  if (inline) {
    // A pill: the label is the placeholder and the accessible name; the words under it are for screen readers; the button is an arrow inside the pill.
    form.classList.add('bones-free-form--pill');
    fieldLabel.classList.add('bones-sr-only');
    hint.classList.add('bones-sr-only');
    input.placeholder = deps.label;
    submit.replaceChildren(iconSvg(doc, 'play'));
    submit.setAttribute('aria-label', FREE_TEXT.submit);
    submit.classList.remove('bones-btn--secondary');
    submit.classList.add('bones-btn--icon', 'bones-free-go');
  }
  form.append(fieldLabel, input, hint, submit, ...(inline ? [] : [reason]));
  body.append(form, ...(inline ? [] : [message]));

  // The card of a pass: what is practised, how it went (icon and text), and two secondary actions.
  const card = h(doc, 'div', 'bones-free-card');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', FREE_TEXT.cardName);
  card.hidden = true;
  const title = h(doc, 'p', 'bones-free-title');
  const status = h(doc, 'p', 'bones-free-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const statusIcon = h(doc, 'span', 'bones-free-status-icon');
  statusIcon.setAttribute('aria-hidden', 'true');
  const statusText = h(doc, 'span', 'bones-free-status-text');
  status.append(statusIcon, statusText);
  const actions = h(doc, 'div', 'bones-free-actions');
  const retry = button(doc, { label: FREE_TEXT.retry, variant: 'secondary', onClick: () => deps.retry() });
  const leave = button(doc, {
    label: FREE_TEXT.leave,
    variant: 'secondary',
    icon: 'back',
    onClick: () => {
      deps.leave();
      (deps.inline ? input : toggle).focus();
    },
  });
  actions.append(retry, leave);
  card.append(title, status, actions);

  if (deps.inline) {
    section.classList.add('bones-free--pill');
    body.hidden = false;
    section.append(body);
    // The reason and the message are said in the speech bubble (`notify`); here they are for screen readers only, so the screen shows no extra words.
    reason.classList.add('bones-sr-only');
    message.classList.add('bones-sr-only');
    // The pass's verdict is said in the bubble too, so on the card it is for screen readers only: the message shows once (Felina's review after task 6).
    status.classList.add('bones-sr-only');
    deps.inline.detail.append(reason, message, card);
  } else section.append(toggle, body, card);
  root.append(section);

  let open = false;
  const setOpen = (next: boolean, focus: 'field' | 'toggle' | null): void => {
    open = next;
    body.hidden = !next;
    toggle.setAttribute('aria-expanded', String(next));
    toggle.classList.toggle('bones-free-toggle--open', next);
    const icon = toggle.querySelector('svg');
    if (icon) icon.replaceWith(iconSvg(doc, next ? 'back' : 'plus'));
    if (focus === 'field') input.focus();
    if (focus === 'toggle') toggle.focus();
  };
  toggle.addEventListener('click', () => setOpen(!open, open ? null : 'field'));
  // Esc closes the field and gives the focus back to the toggle. It stops here, so it never reaches the lesson's own Esc.
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false, 'toggle');
  };
  body.addEventListener('keydown', onKey);

  const showReason = (text: string | null, say = false): void => {
    reason.textContent = text ?? '';
    reason.hidden = text === null;
    if (say && text !== null) deps.notify?.(text); // said in the bubble only when the learner asked, never on a quiet update
  };
  let lastSeq = -1;
  let lastCard = '';
  const update = (): void => {
    const v = deps.view();
    const playing = deps.demoPlaying();
    submit.setAttribute('aria-disabled', String(playing));
    if (playing) showReason(FREE_TEXT.demoPlaying);
    else if (reason.textContent === FREE_TEXT.demoPlaying) showReason(null);
    const msg = v.freeMessage ?? null;
    if (msg !== null && msg.seq !== lastSeq) {
      lastSeq = msg.seq;
      message.textContent = msg.text;
      deps.notify?.(msg.text);
    }
    const pass = v.free ?? null;
    card.hidden = pass === null;
    if (pass !== null) {
      const st = passStatus(pass);
      const key = `${pass.item.id}|${st.kind}|${st.text}`;
      if (key !== lastCard) {
        lastCard = key;
        title.textContent = pass.item.label;
        card.dataset['status'] = st.kind;
        statusIcon.replaceChildren(iconSvg(doc, STATUS_ICON[st.kind]));
        statusText.textContent = st.text;
      }
    } else lastCard = '';
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (submit.getAttribute('aria-disabled') === 'true') {
      showReason(FREE_TEXT.demoPlaying, true);
      return;
    }
    const text = input.value.trim();
    if (text === '') {
      message.textContent = FREE_TEXT.empty;
      deps.notify?.(FREE_TEXT.empty);
      input.focus();
      return;
    }
    const outcome = deps.ask(text);
    const why = unavailableReason(outcome, deps.view().paused);
    showReason(why, true);
    // Keep what the learner typed when nothing happened or the text needs changing; clear it once an item is being practised.
    if (outcome === 'started') input.value = '';
    update();
  });
  update();

  return {
    element: section,
    update,
    destroy() {
      body.removeEventListener('keydown', onKey);
      section.remove();
    },
  };
}

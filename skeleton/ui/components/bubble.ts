import { h } from '../dom';

export interface SpeechBubbleOptions {
  /** The coach's head (a character SVG). Decorative: the text carries the meaning. */
  readonly character: Element;
  /** The coach's display name, read before the text. */
  readonly coachName: string;
  /** The prominent form for the demonstration panel: the display font at `--bones-font-size-bubble`, so the instruction is easy to read (first-run-fixes 2.13). */
  readonly large?: boolean;
}

export interface SpeechBubble {
  readonly element: HTMLElement;
  /** Shows the active prompt. The bubble never stays empty of the latest prompt (Req 9.6). */
  setText(text: string): void;
  text(): string;
  /** `off` only while the transcript log is visible and announces the same text (Req 5.4, 20.4). */
  setLive(mode: 'polite' | 'off'): void;
}

/** The coach's speech bubble: the head, a tail pointing at it, and the caption text of the active prompt. */
export function speechBubble(doc: Document, opts: SpeechBubbleOptions): SpeechBubble {
  const element = h(doc, 'div', opts.large ? 'bones-bubble bones-bubble--large' : 'bones-bubble');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  const head = h(doc, 'div', 'bones-bubble-head');
  head.setAttribute('aria-hidden', 'true');
  head.append(opts.character);
  const body = h(doc, 'div', 'bones-bubble-body');
  const speaker = h(doc, 'span', 'bones-sr-only', `${opts.coachName} says: `);
  const text = h(doc, 'p', 'bones-bubble-text');
  const tail = h(doc, 'span', 'bones-bubble-tail');
  tail.setAttribute('aria-hidden', 'true');
  body.append(speaker, text, tail);
  element.append(head, body);
  return {
    element,
    setText: (t) => void (text.textContent = t),
    text: () => text.textContent ?? '',
    setLive: (mode) => element.setAttribute('aria-live', mode),
  };
}

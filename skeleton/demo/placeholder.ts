import { h } from '../ui/dom';

export interface PlaceholderView {
  readonly element: HTMLElement;
  setText(text: string): void;
  text(): string;
}

/**
 * What the "Bones shows you" panel shows for an item with no demonstration at all: the text, in a note. It is a notice and not a mistake: no danger colour, no outline, no
 * canvas. The coach character is drawn by the view around it (decorative), so the words are what a screen reader gets.
 */
export function renderPlaceholder(doc: Document): PlaceholderView {
  const element = h(doc, 'p', 'bones-demo-placeholder');
  element.setAttribute('role', 'note');
  return {
    element,
    setText: (text) => void (element.textContent = text),
    text: () => element.textContent ?? '',
  };
}

import { speakerLabel } from '../coach/text';

export interface CaptionPanel {
  readonly element: HTMLElement;
  /** Adds a caption. Each line says who spoke, in words, so the speaker is never shown by colour alone. */
  show(text: string): void;
  clear(): void;
}

const MAX_LINES = 20;

/**
 * The Caption_Panel (Req 21.4, 21.5, 27.2): a polite live log with the shared text colours, which
 * meet WCAG AA on the surface colour (checked in tokens.test.ts).
 */
export function createCaptionPanel(doc: Document, coachName = 'Bones'): CaptionPanel {
  const element = doc.createElement('div');
  element.className = 'bones-captions';
  element.setAttribute('role', 'log');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-label', 'Captions');
  return {
    element,
    show(text) {
      const line = doc.createElement('p');
      line.className = 'bones-caption bones-caption-local';
      line.textContent = `${speakerLabel(coachName)}${text}`;
      element.append(line);
      while (element.childElementCount > MAX_LINES) element.firstElementChild?.remove();
    },
    clear() {
      element.replaceChildren();
    },
  };
}

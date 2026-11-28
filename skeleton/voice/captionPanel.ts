import { speakerLabel } from '../coach/text';

export interface CaptionPanel {
  readonly element: HTMLElement;
  /**
   * Adds a caption. A relay caption that carries an utterance id replaces the earlier caption of the
   * same utterance until it is final, so a streamed prompt grows in place. Each line says who spoke,
   * in words, so the source is never shown by colour alone.
   */
  show(text: string, source: 'local' | 'relay', meta?: { readonly utteranceId: string; readonly final: boolean }): void;
  /**
   * Shows a live preview of what the microphone is hearing as one line, "Hearing: …", updated in place (Req 6.11).
   * `null` removes it. A preview is a caption only: it is never judged.
   */
  hearing(text: string | null): void;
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
  const open = new Map<string, HTMLElement>();
  let preview: HTMLElement | null = null;

  return {
    element,
    show(text, source, meta) {
      const label = speakerLabel(coachName, source);
      const existing = meta ? open.get(meta.utteranceId) : undefined;
      let line = existing;
      if (!line) {
        line = doc.createElement('p');
        line.className = `bones-caption bones-caption-${source}`;
        element.append(line);
        while (element.childElementCount > MAX_LINES) element.firstElementChild?.remove();
        for (const [id, l] of open) if (!element.contains(l)) open.delete(id);
      }
      line.textContent = `${label}${text}`;
      if (meta) {
        if (meta.final) open.delete(meta.utteranceId);
        else open.set(meta.utteranceId, line);
      }
    },
    hearing(value) {
      if (value === null || value.trim().length === 0) {
        preview?.remove();
        preview = null;
        return;
      }
      if (!preview) {
        preview = doc.createElement('p');
        preview.className = 'bones-caption bones-caption-hearing';
        element.append(preview);
      }
      preview.textContent = `Hearing: ${value}`;
    },
    clear() {
      element.replaceChildren();
      open.clear();
      preview = null;
    },
  };
}

/** The part of an element the live region needs. Real DOM elements satisfy it. */
export interface LiveRegionElement {
  setAttribute(name: string, value: string): void;
  textContent: string | null;
  className: string;
}

/** The part of a Document the live region needs. */
export interface LiveRegionDocument {
  createElement(tag: string): LiveRegionElement;
}

export interface LiveRegion {
  /** The element to put in the page. */
  readonly element: LiveRegionElement;
  /** Speaks a message through assistive technology. */
  announce(message: string): void;
  clear(): void;
}

/**
 * Creates the ARIA live region (Req 27.6). `role="status"` with `aria-live="polite"` and
 * `aria-atomic="true"`, so Paused, resume, mistake and success changes are read without
 * interrupting. The text is hidden visually with `bones-sr-only`; the visible banner and labels
 * are drawn separately by the Avatar.
 */
export function createLiveRegion(doc: LiveRegionDocument): LiveRegion {
  const element = doc.createElement('div');
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  element.className = 'bones-sr-only';
  let last = '';
  return {
    element,
    announce(message) {
      // Repeating the same message still needs a change in the text for a screen reader to read it again.
      element.textContent = message === last ? `${message}\u00a0` : message;
      last = element.textContent;
    },
    clear() {
      element.textContent = '';
      last = '';
    },
  };
}

// Which keyboard events reach an App's Interpreter. Pure: no DOM, no clock. The browser listener reads the event and the focused element's tag name, and this function says
// whether to deliver the key. Generic: it names no App and no key set.

/** The part of a keyboard event the rule reads. */
export interface KeyEventLike {
  readonly key: string;
  /** The browser's auto-repeat flag. */
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/** Tag names whose elements use keys themselves, so a key typed there belongs to them. */
const OWN_KEY_TAGS: readonly string[] = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'];

/** What the Interpreter is sent for a key going down: the key as the browser names it, and whether it is an auto-repeat. */
export interface KeyDelivery {
  readonly key: string;
  readonly repeat: boolean;
}

/**
 * Every key goes to the App's Interpreter as a key-down, with the browser's repeat mark, except while Ctrl, Meta or Alt is held (those are the browser's and the screen
 * reader's keys) or while a field or a button has focus (they use keys themselves). The same rule holds with the Tools tray open or closed. Key-ups are not delivered.
 */
export function keyDelivery(event: KeyEventLike, focusTag: string | undefined): KeyDelivery | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (focusTag !== undefined && OWN_KEY_TAGS.includes(focusTag.toUpperCase())) return null;
  return { key: event.key, repeat: event.repeat };
}

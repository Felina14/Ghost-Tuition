// Declared keys (the manifest `keys` list): which keyboard events reach an App's Interpreter, and as what. Pure: no DOM, no clock. The browser listener
// reads the event, the focused element and the held keys, and this function says what to deliver. Generic: it names no App and no key set.
/** What has focus: a field the learner types in, a button, or something else. */
export type KeyFocus = 'text' | 'button' | 'other';

/** The focus kind of an element, from its tag name and whether it is editable text. */
export function focusKind(tagName: string | undefined, editable = false): KeyFocus {
  const tag = tagName?.toUpperCase();
  if (editable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return 'text';
  return tag === 'BUTTON' ? 'button' : 'other';
}

/** The part of a keyboard event the filter reads. */
export interface KeyEventLike {
  readonly type: 'keydown' | 'keyup';
  readonly key: string;
  /** The browser's auto-repeat flag. */
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/** The declared keys that are down, sorted, so the state is plain data. */
export interface KeyHold {
  readonly held: readonly string[];
}

export const NO_KEYS_HELD: KeyHold = { held: [] };

/** What the Interpreter is sent for a key, without a time (the caller adds it): a key going down (`repeat` for an auto-repeat) or coming up. */
export type KeyDelivery =
  | { readonly kind: 'key'; readonly key: string; readonly repeat?: true }
  | { readonly kind: 'key-up'; readonly key: string };

export interface KeyFilterResult {
  readonly state: KeyHold;
  /** What to send the Interpreter, in order, without a time (the caller adds it). */
  readonly deliver: readonly KeyDelivery[];
  /** True when the event was one of the declared keys and was used, so the caller may stop the browser's own action for it. */
  readonly handled: boolean;
  /** True when the App declares no `keys`, so the caller keeps the older behaviour of the listener and nothing here applies. */
  readonly legacy: boolean;
}

const sortedUnique = (keys: readonly string[]): string[] => [...new Set(keys)].sort();

/**
 * What a keyboard event does for an App that declares `keys`. Only declared keys are delivered, in lower case. A key that is already down, or that the browser
 * repeats, is delivered once as down and afterwards marked `repeat`. Nothing is delivered while a text field has focus, or while Ctrl, Meta or Alt is held (those
 * are the browser's and the screen reader's keys). A button having focus does not stop a declared key (only Space and Enter act on a button, and they cannot be
 * declared). A key that is down is always let up, whatever has focus, so it never stays stuck. With no `keys` declared the result is `legacy`.
 */
export function filterKey(declared: readonly string[] | undefined, hold: KeyHold, event: KeyEventLike, focus: KeyFocus): KeyFilterResult {
  if (declared === undefined) return { state: hold, deliver: [], handled: false, legacy: true };
  const none: KeyFilterResult = { state: hold, deliver: [], handled: false, legacy: false };
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!declared.includes(key)) return none;
  const down = hold.held.includes(key);
  if (event.type === 'keyup') {
    if (!down) return none;
    return { state: { held: hold.held.filter((k) => k !== key) }, deliver: [{ kind: 'key-up', key }], handled: true, legacy: false };
  }
  if (focus === 'text' || event.ctrlKey || event.metaKey || event.altKey) return none;
  if (down) return { state: hold, deliver: [{ kind: 'key', key, repeat: true }], handled: true, legacy: false };
  // A repeat of a key that was never seen going down (it went down while a text field had focus, say) is not a press: it is ignored until the key is let go.
  if (event.repeat) return none;
  return { state: { held: sortedUnique([...hold.held, key]) }, deliver: [{ kind: 'key', key }], handled: true, legacy: false };
}

/** The window lost focus: every key that is down is let up, in order, and nothing is held. */
export function releaseAllKeys(hold: KeyHold): KeyFilterResult {
  return { state: NO_KEYS_HELD, deliver: hold.held.map((key): KeyDelivery => ({ kind: 'key-up', key })), handled: hold.held.length > 0, legacy: false };
}

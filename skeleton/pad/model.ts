// The state of an on-screen pad of buttons, as a pure reducer (no DOM, no clock). A button is down while a pointer holds it or while it is toggled on. Going down
// and coming up are the only things delivered: the key of the button goes down, and later up, exactly as if that key had been pressed and released. Generic.

/** Which pointers hold each button, and which buttons are toggled on. Plain data. */
export interface PadState {
  readonly pointers: Readonly<Record<string, readonly number[]>>;
  readonly toggled: readonly string[];
}

export const EMPTY_PAD: PadState = { pointers: {}, toggled: [] };

export type PadInput =
  /** A pointer (a finger, a mouse, a pen) went down on the button of `key`. */
  | { readonly kind: 'press'; readonly key: string; readonly pointer: number }
  /** That pointer went up, was cancelled, or lost the button. */
  | { readonly kind: 'release'; readonly key: string; readonly pointer: number }
  /** The button was activated from the keyboard or an assistive technology: it stays down until toggled again. */
  | { readonly kind: 'toggle'; readonly key: string }
  /** Everything lets go (the lesson paused, the pad was hidden, or the page lost focus). */
  | { readonly kind: 'reset' };

/** What the Interpreter is sent for the pad: the same key inputs the keyboard would give, without a time. */
export type PadDelivery = { readonly kind: 'key'; readonly key: string } | { readonly kind: 'key-up'; readonly key: string };

export interface PadOutcome {
  readonly state: PadState;
  readonly deliver: readonly PadDelivery[];
}

/** True while the button of `key` is held by a pointer or toggled on. */
export function padDown(state: PadState, key: string): boolean {
  return (state.pointers[key]?.length ?? 0) > 0 || state.toggled.includes(key);
}

/** The keys that are down, in the order of the pad's buttons. */
export function padKeysDown(state: PadState, keys: readonly string[]): string[] {
  return keys.filter((k) => padDown(state, k));
}

const withPointers = (state: PadState, key: string, list: readonly number[]): PadState => {
  const pointers = { ...state.pointers };
  if (list.length === 0) delete pointers[key];
  else pointers[key] = list;
  return { ...state, pointers };
};

/**
 * One input. `keys` are the keys of the pad's buttons: an input for another key changes nothing. Each button is independent, so up to all of them can be down at once
 * (several fingers). A button is delivered as down once when it first goes down and as up once when its last holder lets go and it is not toggled on.
 */
export function reducePad(state: PadState, input: PadInput, keys: readonly string[]): PadOutcome {
  if (input.kind === 'reset') {
    const deliver = padKeysDown(state, keys).map((key): PadDelivery => ({ kind: 'key-up', key }));
    return { state: EMPTY_PAD, deliver };
  }
  if (!keys.includes(input.key)) return { state, deliver: [] };
  const key = input.key;
  const before = padDown(state, key);
  let next = state;
  if (input.kind === 'press') {
    const held = state.pointers[key] ?? [];
    if (held.includes(input.pointer)) return { state, deliver: [] };
    next = withPointers(state, key, [...held, input.pointer]);
  } else if (input.kind === 'release') {
    const held = state.pointers[key] ?? [];
    if (!held.includes(input.pointer)) return { state, deliver: [] };
    next = withPointers(state, key, held.filter((p) => p !== input.pointer));
  } else {
    next = { ...state, toggled: state.toggled.includes(key) ? state.toggled.filter((k) => k !== key) : [...state.toggled, key] };
  }
  const after = padDown(next, key);
  if (before === after) return { state: next, deliver: [] };
  return { state: next, deliver: [{ kind: after ? 'key' : 'key-up', key }] };
}

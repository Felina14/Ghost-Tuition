import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { keyDelivery, type KeyEventLike } from './keys';

// P90: which keyboard events reach an App's Interpreter. Fixtures use plain keys and tag names; an independent reference table is written out by hand.
const ev = (key: string, over: Partial<KeyEventLike> = {}): KeyEventLike => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...over });

/** The keys the counting App on the Hub uses, and that must keep working. */
const COUNTING_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'b', 'B', 'Enter', 'Backspace', 'Escape'] as const;

describe('keyDelivery', () => {
  it('delivers each of the counting keys, exhaustively, on the page and with another element focused', () => {
    for (const key of COUNTING_KEYS) {
      for (const tag of [undefined, 'BODY', 'DIV', 'CANVAS']) expect(keyDelivery(ev(key), tag), `${key} on ${String(tag)}`).toEqual({ key, repeat: false });
      expect(keyDelivery(ev(key, { repeat: true }), 'BODY')).toEqual({ key, repeat: true });
    }
  });

  it('delivers nothing while a field or a button has focus, in any letter case of the tag', () => {
    for (const key of COUNTING_KEYS) for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'input', 'button']) expect(keyDelivery(ev(key), tag), `${key} on ${tag}`).toBeNull();
  });

  it('delivers nothing with Ctrl, Meta or Alt held', () => {
    for (const key of COUNTING_KEYS) for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) expect(keyDelivery(ev(key, { [mod]: true }), undefined), `${key} ${mod}`).toBeNull();
  });

  it('property: a key is delivered if and only if no modifier is held and the focused tag is not a field or a button; the key and repeat mark pass through unchanged', () => {
    const tags = fc.constantFrom<string | undefined>(undefined, 'BODY', 'DIV', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'CANVAS');
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), tags, (key, repeat, ctrlKey, metaKey, altKey, tag) => {
        const blocked = ctrlKey || metaKey || altKey || (tag !== undefined && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag));
        const out = keyDelivery({ key, repeat, ctrlKey, metaKey, altKey }, tag);
        expect(out).toEqual(blocked ? null : { key, repeat });
      }),
    );
  });
});

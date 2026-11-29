import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filterKey, focusKind, NO_KEYS_HELD, releaseAllKeys, type KeyDelivery, type KeyEventLike, type KeyFocus, type KeyHold } from './keys';

// P21 (pure part): which keyboard events reach an App's Interpreter. Fixtures use made-up keys.

const DECLARED = ['a', 'b', 'c', 'x'] as const;
const POOL = ['a', 'b', 'c', 'x', 'A', 'B', 'z', 'Shift', ' ', 'Enter', 'q'] as const;

type Step =
  | { readonly kind: 'down'; readonly key: string; readonly repeat: boolean; readonly focus: KeyFocus; readonly mod: boolean }
  | { readonly kind: 'up'; readonly key: string; readonly focus: KeyFocus }
  | { readonly kind: 'blur' };

const arbFocus = fc.constantFrom<KeyFocus>('text', 'button', 'other');
const arbStep: fc.Arbitrary<Step> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('down' as const), key: fc.constantFrom(...POOL), repeat: fc.boolean(), focus: arbFocus, mod: fc.boolean() }) },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('up' as const), key: fc.constantFrom(...POOL), focus: arbFocus }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'blur' as const }) },
);

const event = (type: 'keydown' | 'keyup', key: string, repeat = false, mod = false): KeyEventLike => ({ type, key, repeat, ctrlKey: mod, metaKey: false, altKey: false });

/** A hand-written model of the rules, one event at a time. */
function model(held: Set<string>, step: Step): KeyDelivery[] {
  if (step.kind === 'blur') {
    const out = [...held].sort().map((key): KeyDelivery => ({ kind: 'key-up', key }));
    held.clear();
    return out;
  }
  const key = step.key.length === 1 ? step.key.toLowerCase() : step.key;
  if (!(DECLARED as readonly string[]).includes(key)) return [];
  if (step.kind === 'up') {
    if (!held.has(key)) return [];
    held.delete(key);
    return [{ kind: 'key-up', key }];
  }
  if (step.focus === 'text' || step.mod) return [];
  if (held.has(key)) return [{ kind: 'key', key, repeat: true }];
  if (step.repeat) return []; // a repeat of a key never seen going down is not a press
  held.add(key);
  return [{ kind: 'key', key }];
}

function runFilter(declared: readonly string[] | undefined, steps: readonly Step[]): { out: KeyDelivery[][]; hold: KeyHold; legacy: boolean[] } {
  let hold = NO_KEYS_HELD;
  const out: KeyDelivery[][] = [];
  const legacy: boolean[] = [];
  for (const s of steps) {
    const r = s.kind === 'blur' ? releaseAllKeys(hold) : filterKey(declared, hold, s.kind === 'down' ? event('keydown', s.key, s.repeat, s.mod) : event('keyup', s.key), s.focus);
    hold = r.state;
    out.push([...r.deliver]);
    legacy.push(r.legacy);
  }
  return { out, hold, legacy };
}

describe('P21: declared key delivery (Req 4.1, 4.2, 4.6, 4.7, 9.5, 15.2)', () => {
  it('delivers what the hand-written model says, for any sequence of keys, repeats, focus changes and blurs', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 60 }), (steps) => {
        const held = new Set<string>();
        const expected = steps.map((s) => model(held, s));
        const { out, hold } = runFilter(DECLARED, steps);
        expect(out).toEqual(expected);
        expect(hold.held).toEqual([...held].sort());
      }),
    );
  });

  it('delivers only declared keys, in lower case, whatever the event', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 60 }), (steps) => {
        for (const d of runFilter(DECLARED, steps).out.flat()) expect(DECLARED as readonly string[]).toContain(d.key);
      }),
    );
  });

  it('marks a key that is already down as repeat, sends the first down without the mark, and ignores a repeat of a key never seen going down', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 60 }), (steps) => {
        const down = new Set<string>();
        for (const d of runFilter(DECLARED, steps).out.flat()) {
          if (d.kind === 'key-up') down.delete(d.key);
          else if (down.has(d.key)) expect(d.repeat, d.key).toBe(true);
          else {
            expect(d.repeat, `first down of ${d.key}`).toBeUndefined();
            down.add(d.key);
          }
        }
      }),
    );
    expect(filterKey(DECLARED, NO_KEYS_HELD, event('keydown', 'a', true), 'other')).toEqual({ state: NO_KEYS_HELD, deliver: [], handled: false, legacy: false });
  });

  it('keeps downs and ups balanced per key, and lets every held key up on blur', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 60 }), (steps) => {
        const { out, hold } = runFilter(DECLARED, [...steps, { kind: 'blur' }]);
        expect(hold.held).toEqual([]);
        const open = new Set<string>();
        for (const d of out.flat()) {
          if (d.kind === 'key' && d.repeat !== true) {
            expect(open.has(d.key), `second down of ${d.key}`).toBe(false);
            open.add(d.key);
          } else if (d.kind === 'key-up') {
            expect(open.has(d.key), `up of ${d.key} that is not down`).toBe(true);
            open.delete(d.key);
          }
        }
        expect(open.size).toBe(0);
      }),
    );
  });

  it('delivers no key-down while a text field has focus or a modifier is held, but still lets a held key up', () => {
    fc.assert(
      fc.property(fc.constantFrom(...DECLARED), fc.boolean(), (key, mod) => {
        const typing = filterKey(DECLARED, NO_KEYS_HELD, event('keydown', key, false, mod), mod ? 'other' : 'text');
        expect(typing.deliver).toEqual([]);
        expect(typing.handled).toBe(false);
        const down = filterKey(DECLARED, NO_KEYS_HELD, event('keydown', key), 'other');
        const up = filterKey(DECLARED, down.state, event('keyup', key), 'text');
        expect(up.deliver).toEqual([{ kind: 'key-up', key }]);
      }),
    );
  });

  it('delivers a declared key while a button has focus, and never delivers Space or Enter', () => {
    for (const key of DECLARED) expect(filterKey(DECLARED, NO_KEYS_HELD, event('keydown', key), 'button').deliver).toEqual([{ kind: 'key', key }]);
    for (const key of [' ', 'Enter', 'Tab', 'Escape']) expect(filterKey(DECLARED, NO_KEYS_HELD, event('keydown', key), 'other').deliver).toEqual([]);
  });

  it('is legacy, and delivers nothing, for an App that declares no keys', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 30 }), (steps) => {
        const { out, legacy, hold } = runFilter(undefined, steps.filter((s) => s.kind !== 'blur'));
        expect(out.flat()).toEqual([]);
        expect(legacy.every(Boolean)).toBe(true);
        expect(hold).toBe(NO_KEYS_HELD);
      }),
    );
  });

  it('lets up several held keys on blur, in order, and says nothing when none are held', () => {
    let hold: KeyHold = NO_KEYS_HELD;
    for (const key of ['x', 'a', 'c']) hold = filterKey(DECLARED, hold, event('keydown', key), 'other').state;
    expect(releaseAllKeys(hold).deliver).toEqual([{ kind: 'key-up', key: 'a' }, { kind: 'key-up', key: 'c' }, { kind: 'key-up', key: 'x' }]);
    expect(releaseAllKeys(NO_KEYS_HELD)).toEqual({ state: NO_KEYS_HELD, deliver: [], handled: false, legacy: false });
  });

  it('reads a key in either case and treats an empty declared list as no key', () => {
    expect(filterKey(DECLARED, NO_KEYS_HELD, event('keydown', 'A'), 'other').deliver).toEqual([{ kind: 'key', key: 'a' }]);
    expect(filterKey([], NO_KEYS_HELD, event('keydown', 'a'), 'other')).toEqual({ state: NO_KEYS_HELD, deliver: [], handled: false, legacy: false });
  });

  it('tells the focus kind from the element', () => {
    expect(focusKind('INPUT')).toBe('text');
    expect(focusKind('textarea')).toBe('text');
    expect(focusKind('SELECT')).toBe('text');
    expect(focusKind('DIV', true)).toBe('text');
    expect(focusKind('BUTTON')).toBe('button');
    expect(focusKind('DIV')).toBe('other');
    expect(focusKind(undefined)).toBe('other');
  });
});

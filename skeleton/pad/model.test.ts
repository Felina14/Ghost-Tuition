import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EMPTY_PAD, padDown, padKeysDown, reducePad, type PadDelivery, type PadInput, type PadState } from './model';

// P22 (pure part): the pad's state under any multi-touch and toggle sequence. Fixtures use made-up keys.

const KEYS = ['a', 'b', 'c', 'x', 'y', 'z'] as const;
const arbInput: fc.Arbitrary<PadInput> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('press' as const), key: fc.constantFrom(...KEYS, 'q'), pointer: fc.integer({ min: 1, max: 4 }) }) },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('release' as const), key: fc.constantFrom(...KEYS, 'q'), pointer: fc.integer({ min: 1, max: 4 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('toggle' as const), key: fc.constantFrom(...KEYS, 'q') }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'reset' as const }) },
);

/** A hand-written model: each key has the set of pointers on it and a toggle flag. */
class Model {
  readonly held = new Map<string, Set<number>>();
  readonly toggled = new Set<string>();
  down(key: string): boolean {
    return (this.held.get(key)?.size ?? 0) > 0 || this.toggled.has(key);
  }
  apply(input: PadInput): PadDelivery[] {
    if (input.kind === 'reset') {
      const up = KEYS.filter((k) => this.down(k)).map((key): PadDelivery => ({ kind: 'key-up', key }));
      this.held.clear();
      this.toggled.clear();
      return up;
    }
    if (!(KEYS as readonly string[]).includes(input.key)) return [];
    const before = this.down(input.key);
    const set = this.held.get(input.key) ?? new Set<number>();
    if (input.kind === 'press') set.add(input.pointer);
    else if (input.kind === 'release') set.delete(input.pointer);
    else if (this.toggled.has(input.key)) this.toggled.delete(input.key);
    else this.toggled.add(input.key);
    this.held.set(input.key, set);
    const after = this.down(input.key);
    return before === after ? [] : [{ kind: after ? 'key' : 'key-up', key: input.key }];
  }
}

describe('P22: the pad model (Req 5.1 to 5.8, 15.2)', () => {
  it('follows the hand-written model for any presses, releases, toggles and resets, delivering exactly the changes of state', () => {
    fc.assert(
      fc.property(fc.array(arbInput, { maxLength: 80 }), (inputs) => {
        const model = new Model();
        let state: PadState = EMPTY_PAD;
        for (const input of inputs) {
          const out = reducePad(state, input, KEYS);
          expect(out.deliver).toEqual(model.apply(input));
          state = out.state;
          for (const k of KEYS) expect(padDown(state, k), k).toBe(model.down(k));
        }
      }),
    );
  });

  it('keeps the buttons independent: an input for one key never changes another key', () => {
    fc.assert(
      fc.property(fc.array(arbInput, { maxLength: 40 }), arbInput, (inputs, last) => {
        let state: PadState = EMPTY_PAD;
        for (const input of inputs) state = reducePad(state, input, KEYS).state;
        if (last.kind === 'reset') return;
        const out = reducePad(state, last, KEYS);
        for (const k of KEYS.filter((k) => k !== last.key)) expect(padDown(out.state, k)).toBe(padDown(state, k));
      }),
    );
  });

  it('delivers downs and ups in strict turns for each key, and a reset leaves every key up', () => {
    fc.assert(
      fc.property(fc.array(arbInput, { maxLength: 80 }), (inputs) => {
        let state: PadState = EMPTY_PAD;
        const delivered: PadDelivery[] = [];
        for (const input of [...inputs, { kind: 'reset' as const }]) {
          const out = reducePad(state, input, KEYS);
          state = out.state;
          delivered.push(...out.deliver);
        }
        expect(state).toEqual(EMPTY_PAD);
        const open = new Set<string>();
        for (const d of delivered) {
          expect(open.has(d.key), `${d.kind} ${d.key}`).toBe(d.kind === 'key-up');
          if (d.kind === 'key') open.add(d.key);
          else open.delete(d.key);
        }
        expect(open.size).toBe(0);
      }),
    );
  });

  it('holds a toggled button down through any pointer press and release, and lets go only when toggled again', () => {
    fc.assert(
      fc.property(fc.constantFrom(...KEYS), fc.array(fc.integer({ min: 1, max: 4 }), { maxLength: 6 }), (key, pointers) => {
        let out = reducePad(EMPTY_PAD, { kind: 'toggle', key }, KEYS);
        expect(out.deliver).toEqual([{ kind: 'key', key }]);
        for (const p of pointers) {
          out = reducePad(out.state, { kind: 'press', key, pointer: p }, KEYS);
          expect(out.deliver).toEqual([]);
          out = reducePad(out.state, { kind: 'release', key, pointer: p }, KEYS);
          expect(out.deliver).toEqual([]);
          expect(padDown(out.state, key)).toBe(true);
        }
        out = reducePad(out.state, { kind: 'toggle', key }, KEYS);
        expect(out.deliver).toEqual([{ kind: 'key-up', key }]);
      }),
    );
  });

  it('lets up a button only when its last finger lifts, and a second press by the same finger does nothing', () => {
    let o = reducePad(EMPTY_PAD, { kind: 'press', key: 'a', pointer: 1 }, KEYS);
    expect(o.deliver).toEqual([{ kind: 'key', key: 'a' }]);
    expect(reducePad(o.state, { kind: 'press', key: 'a', pointer: 1 }, KEYS).deliver).toEqual([]);
    o = reducePad(o.state, { kind: 'press', key: 'a', pointer: 2 }, KEYS);
    expect(o.deliver).toEqual([]);
    o = reducePad(o.state, { kind: 'release', key: 'a', pointer: 1 }, KEYS);
    expect(o.deliver).toEqual([]);
    o = reducePad(o.state, { kind: 'release', key: 'a', pointer: 2 }, KEYS);
    expect(o.deliver).toEqual([{ kind: 'key-up', key: 'a' }]);
    expect(reducePad(o.state, { kind: 'release', key: 'a', pointer: 2 }, KEYS).deliver).toEqual([]);
  });

  it('can hold all the buttons at once, and reports them in the order of the pad', () => {
    let state: PadState = EMPTY_PAD;
    [...KEYS].reverse().forEach((key, i) => (state = reducePad(state, { kind: 'press', key, pointer: i + 1 }, KEYS).state));
    expect(padKeysDown(state, KEYS)).toEqual([...KEYS]);
    expect(reducePad(state, { kind: 'reset' }, KEYS).deliver.map((d) => d.key)).toEqual([...KEYS]);
  });

  it('ignores a key that is not on the pad', () => {
    expect(reducePad(EMPTY_PAD, { kind: 'press', key: 'q', pointer: 1 }, KEYS)).toEqual({ state: EMPTY_PAD, deliver: [] });
    expect(reducePad(EMPTY_PAD, { kind: 'toggle', key: 'q' }, KEYS)).toEqual({ state: EMPTY_PAD, deliver: [] });
  });
});

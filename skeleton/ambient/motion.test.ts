// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LEAN_MOTION_STORAGE_KEY } from '../constants';
import { createMotionStore, resolveMotion, type MotionState, type StorageLike } from './motion';

function memoryStorage(initial?: string): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(LEAN_MOTION_STORAGE_KEY, initial);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
const throwingStorage: StorageLike = {
  getItem() {
    throw new Error('denied');
  },
  setItem() {
    throw new Error('full');
  },
};

describe('resolveMotion (P11, exhaustive)', () => {
  it('is on only when the device allows motion and the learner wants it', () => {
    const table: Array<[boolean, boolean, MotionState]> = [
      [false, true, 'on'],
      [false, false, 'off'],
      [true, true, 'off'],
      [true, false, 'off'],
    ];
    for (const [reduced, user, want] of table) expect(resolveMotion(reduced, user)).toBe(want);
  });
});

type Ev = { k: 'user'; v: boolean } | { k: 'reduced'; v: boolean } | { k: 'sub' } | { k: 'unsub' };
const ev: fc.Arbitrary<Ev> = fc.oneof(
  fc.record({ k: fc.constant('user' as const), v: fc.boolean() }),
  fc.record({ k: fc.constant('reduced' as const), v: fc.boolean() }),
  fc.constant({ k: 'sub' as const }),
  fc.constant({ k: 'unsub' as const }),
);

describe('createMotionStore (P11)', () => {
  it('is off whenever reduced motion is on, follows data-motion, and the learner can always turn it off', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.array(ev, { maxLength: 40 }), (startReduced, events) => {
        const doc = document.implementation.createHTMLDocument('t');
        const store = createMotionStore({ reduced: startReduced, storage: memoryStorage(), doc });
        let reduced = startReduced;
        let user = true;
        const unsubs: Array<() => void> = [];
        for (const e of events) {
          if (e.k === 'user') {
            store.setUser(e.v);
            user = e.v;
          } else if (e.k === 'reduced') {
            store.setReduced(e.v);
            reduced = e.v;
          } else if (e.k === 'sub') unsubs.push(store.subscribe(() => undefined));
          else unsubs.pop()?.();
          if (reduced) expect(store.get()).toBe('off');
          expect(store.canTurnOn()).toBe(!reduced);
          expect(store.userOn()).toBe(user);
          expect(store.get()).toBe(reduced || !user ? 'off' : 'on');
          expect(doc.documentElement.dataset['motion']).toBe(store.get());
        }
        store.setUser(false);
        expect(store.get()).toBe('off');
      }),
    );
  });

  it('tells subscribers only about real changes, and not after unsubscribe', () => {
    const store = createMotionStore({ reduced: false });
    const seen: MotionState[] = [];
    const off = store.subscribe((s) => seen.push(s));
    store.setUser(true);
    store.setUser(false);
    store.setReduced(true);
    store.setUser(true);
    store.setReduced(false);
    expect(seen).toEqual(['off', 'on']);
    off();
    store.setUser(false);
    expect(seen).toEqual(['off', 'on']);
  });

  it('saves the choice and reads it back; reduced motion does not overwrite it', () => {
    const storage = memoryStorage();
    const a = createMotionStore({ reduced: false, storage });
    a.setUser(false);
    expect(storage.data.get(LEAN_MOTION_STORAGE_KEY)).toBe('off');
    expect(createMotionStore({ reduced: false, storage }).get()).toBe('off');
    a.setReduced(true);
    expect(storage.data.get(LEAN_MOTION_STORAGE_KEY)).toBe('off');
    expect(createMotionStore({ reduced: false, storage: memoryStorage('on') }).get()).toBe('on');
    expect(createMotionStore({ reduced: false, storage: memoryStorage('junk') }).get()).toBe('on');
  });

  it('never throws when storage throws, and keeps the choice in memory', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 10 }), (choices) => {
        const store = createMotionStore({ reduced: false, storage: throwingStorage });
        expect(store.get()).toBe('on');
        for (const c of choices) {
          store.setUser(c);
          expect(store.userOn()).toBe(c);
          expect(store.get()).toBe(c ? 'on' : 'off');
        }
      }),
    );
  });

  it('puts loop classes on and off with the state', () => {
    const doc = document.implementation.createHTMLDocument('t');
    const el = doc.createElement('div');
    el.setAttribute('data-anim', 'bob');
    doc.body.append(el);
    const store = createMotionStore({ reduced: false, doc });
    expect(doc.documentElement.dataset['motion']).toBe('on');
    expect(el.classList.contains('bob')).toBe(true);
    store.setReduced(true);
    expect(doc.documentElement.dataset['motion']).toBe('off');
    expect(el.classList.contains('bob')).toBe(false);
    store.setReduced(false);
    expect(el.classList.contains('bob')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { createMotionStore } from '../ambient/motion';
import { layerOffsets } from './layers';
import { applyGate, createMotionGate, type VisibilityDoc } from './motionGate';
import { shouldArrive } from './arrival';

function fakeDoc(state: string): VisibilityDoc & { set(s: string): void } {
  const fns = new Set<() => void>();
  let visibility = state;
  return {
    get visibilityState() {
      return visibility;
    },
    addEventListener: (_t, fn) => void fns.add(fn),
    removeEventListener: (_t, fn) => void fns.delete(fn),
    set(s: string) {
      visibility = s;
      [...fns].forEach((fn) => fn());
    },
  };
}

describe('motion gate (P33, P31 gate part)', () => {
  it('P33: allowed only when the device allows motion, the toggle is on and the tab is visible (all 8 combinations)', () => {
    for (const reduced of [false, true]) {
      for (const userOn of [false, true]) {
        for (const visible of [false, true]) {
          const store = createMotionStore({ reduced });
          store.setUser(userOn);
          const gate = createMotionGate(store, fakeDoc(visible ? 'visible' : 'hidden'));
          // Independent reference: a plain conjunction.
          expect(gate.allowed(), `reduced=${reduced} userOn=${userOn} visible=${visible}`).toBe(!reduced && userOn && visible);
        }
      }
    }
  });

  it('P33: the toggle cannot turn motion on against the device setting', () => {
    const store = createMotionStore({ reduced: true });
    const gate = createMotionGate(store, fakeDoc('visible'));
    store.setUser(true);
    expect(gate.allowed()).toBe(false);
    expect(store.canTurnOn()).toBe(false);
  });

  it('P33: subscribers hear every change without a reload, and only changes', () => {
    const store = createMotionStore({ reduced: false });
    const doc = fakeDoc('visible');
    const gate = createMotionGate(store, doc);
    const seen: boolean[] = [];
    const off = gate.subscribe((a) => seen.push(a));
    store.setUser(false);
    store.setUser(false);
    store.setUser(true);
    doc.set('hidden');
    doc.set('visible');
    store.setReduced(true);
    store.setReduced(false);
    expect(seen).toEqual([false, true, false, true, false, true]);
    off();
    store.setUser(false);
    expect(seen).toHaveLength(6);
    gate.destroy();
  });

  it('P31 (gate part): with the gate false the root says off and every pure piece gives its still result', () => {
    const store = createMotionStore({ reduced: false });
    store.setUser(false);
    const gate = createMotionGate(store, fakeDoc('visible'));
    const root = { dataset: {} as Record<string, string | undefined> };
    applyGate(root, gate.allowed());
    expect(root.dataset['motion']).toBe('off');
    applyGate(root, true);
    expect(root.dataset['motion']).toBe('on');
    layerOffsets({ x: 1, y: 1 }, { w: 1280, h: 720 }, gate.allowed()).forEach((o) => expect(o).toEqual({ x: 0, y: 0 }));
    const storage = { getItem: () => null, setItem: () => undefined };
    expect(shouldArrive(storage, gate.allowed())).toBe(false);
  });
});

describe('the performance governor on the gate (task 5.3; Req 11.5)', () => {
  it('setSlow turns motion off, tells subscribers once, and a change of the Motion toggle (the learner own choice) clears it', () => {
    const store = createMotionStore({ reduced: false });
    const gate = createMotionGate(store, fakeDoc('visible'));
    const seen: boolean[] = [];
    gate.subscribe((a) => seen.push(a));
    gate.setSlow(true);
    gate.setSlow(true);
    expect(gate.allowed()).toBe(false);
    expect(seen).toEqual([false]);
    store.setUser(false);
    store.setUser(true);
    expect(gate.allowed()).toBe(true);
    expect(seen).toEqual([false, true]);
    gate.setSlow(false);
    expect(seen).toEqual([false, true]);
  });
});

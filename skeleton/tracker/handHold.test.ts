import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HAND_HOLD_MS } from '../constants';
import type { Landmark } from '../types/frame';
import { EMPTY_HOLD, holdStep, type HandHoldState } from './handHold';

// hand-overlap-tracking, task 4.3: the hold (requirement 2.2, property P-H5).
const pts = (x: number): Landmark[] => Array.from({ length: 21 }, (_, i) => ({ x: x + i / 100, y: 0.5, z: 0, visibility: 0.9 }));
const LEFT = pts(0.6);
const RIGHT = pts(0.2);

describe('holdStep', () => {
  it('records live hands and returns them unchanged and unflagged', () => {
    const out = holdStep(EMPTY_HOLD, { left: LEFT, right: RIGHT }, {}, 100);
    expect(out.hands).toEqual({ left: LEFT, right: RIGHT });
    expect(out.flags).toEqual({});
    expect(out.heldSides).toEqual([]);
    expect(out.state.left?.t).toBe(100);
  });

  it('holds a missing hand at HAND_HOLD_MS - 1 ms and releases it at exactly HAND_HOLD_MS', () => {
    const live = holdStep(EMPTY_HOLD, { left: LEFT, right: RIGHT }, {}, 1000);
    const held = holdStep(live.state, { right: RIGHT }, {}, 1000 + HAND_HOLD_MS - 1);
    expect(held.hands.left).toBe(LEFT);
    expect(held.flags).toEqual({ left: 'held' });
    expect(held.heldSides).toEqual(['left']);
    const gone = holdStep(live.state, { right: RIGHT }, {}, 1000 + HAND_HOLD_MS);
    expect(gone.hands.left).toBeUndefined();
    expect(gone.flags).toEqual({});
    expect(gone.state.left).toBeUndefined(); // the record is cleared
  });

  it('keeps the flags it is given for live sides and adds held for the missing one', () => {
    const live = holdStep(EMPTY_HOLD, { left: LEFT, right: RIGHT }, { left: 'overlap', right: 'overlap' }, 0);
    const out = holdStep(live.state, { right: RIGHT }, { right: 'overlap' }, 50);
    expect(out.flags).toEqual({ left: 'held', right: 'overlap' });
  });

  it('records flagged live hands too, so a hand lost during an overlap is still held', () => {
    const live = holdStep(EMPTY_HOLD, { left: LEFT, right: RIGHT }, { left: 'duplicate-label', right: 'duplicate-label' }, 0);
    const out = holdStep(live.state, {}, {}, 33);
    expect([...out.heldSides].sort()).toEqual(['left', 'right']);
  });

  it('does not hold with a timestamp that is not after the record, and clears the record', () => {
    const live = holdStep(EMPTY_HOLD, { left: LEFT }, {}, 500);
    for (const t of [500, 499, 0]) {
      const out = holdStep(live.state, {}, {}, t);
      expect(out.hands).toEqual({});
      expect(out.state).toEqual({});
    }
  });

  it('P-H5: a hand is never held for HAND_HOLD_MS or longer after its last live frame, and held frames do not refresh the time', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ dt: fc.integer({ min: 1, max: 120 }), left: fc.boolean(), right: fc.boolean() }), { minLength: 1, maxLength: 60 }), (steps) => {
        let state: HandHoldState = EMPTY_HOLD;
        let t = 0;
        const lastLive: { left?: number; right?: number } = {};
        for (const s of steps) {
          t += s.dt;
          const out = holdStep(state, { ...(s.left ? { left: LEFT } : {}), ...(s.right ? { right: RIGHT } : {}) }, {}, t);
          state = out.state;
          for (const side of ['left', 'right'] as const) {
            const live = side === 'left' ? s.left : s.right;
            if (live) {
              lastLive[side] = t;
              expect(out.heldSides).not.toContain(side);
              continue;
            }
            const since = lastLive[side];
            // Independent reference: held exactly while a live frame exists and is less than HAND_HOLD_MS old.
            const expectHeld = since !== undefined && t - since < HAND_HOLD_MS;
            expect(out.heldSides.includes(side), `${side} at ${t}, last live ${since}`).toBe(expectHeld);
            if (expectHeld) expect(out.state[side]?.t).toBe(since);
            if (!expectHeld) delete lastLive[side];
          }
        }
      }),
    );
  });
});

// first-run-fixes task 2.3 (clause 3.4): the first-run fixes do not change the hand hold. The value is pinned so a change is a decision, not an accident.
describe('first-run-fixes preservation: the hand hold is unchanged', () => {
  it('HAND_HOLD_MS is 250 ms', () => {
    expect(HAND_HOLD_MS).toBe(250);
  });
});

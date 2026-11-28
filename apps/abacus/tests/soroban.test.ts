import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyMove, clampCount, stateOf, valueOf } from '../soroban';
import type { Bead, BeadMove, BeadState, Direction, RodState } from '../types';

const UPPERS = [0, 1] as const;
const LOWERS = [0, 1, 2, 3, 4] as const;

/** Independent reference (A1): every state of one rod and its value, built by counting, not by dividing by 10. */
const RODS: readonly RodState[] = UPPERS.flatMap((upper) => LOWERS.map((lower) => ({ upper, lower })));
const TABLE: ReadonlyArray<{ readonly state: BeadState; readonly value: number }> = RODS.flatMap((r2) =>
  RODS.flatMap((r1) => RODS.map((r0) => ({ state: [r0, r1, r2] as const, value: 100 * (5 * r2.upper + r2.lower) + 10 * (5 * r1.upper + r1.lower) + (5 * r0.upper + r0.lower) }))),
);

const arbRod = fc.record({ upper: fc.constantFrom(...UPPERS), lower: fc.constantFrom(...LOWERS) });
const arbState: fc.Arbitrary<BeadState> = fc.tuple(arbRod, arbRod, arbRod);
const arbBead: fc.Arbitrary<Bead> = fc.constantFrom('upper', 'lower');
const arbDirection: fc.Arbitrary<Direction> = fc.constantFrom('set', 'remove');
const arbValidMove: fc.Arbitrary<BeadMove> = fc.record({ rod: fc.constantFrom(0, 1, 2), bead: arbBead, direction: arbDirection, count: fc.integer({ min: 1, max: 4 }) });
/** Moves of any shape: negative, zero, large, fractional and NaN counts and rods outside 0..2. */
const arbAnyMove: fc.Arbitrary<BeadMove> = fc
  .record({
    rod: fc.oneof(fc.constantFrom(0, 1, 2), fc.integer({ min: -3, max: 6 }), fc.double({ noNaN: false })),
    bead: arbBead,
    direction: arbDirection,
    count: fc.oneof(fc.integer({ min: -10, max: 10 }), fc.double({ noNaN: false }), fc.constantFrom(0, 1, 4, 5)),
  })
  .map((m) => m as unknown as BeadMove);

describe('soroban model', () => {
  it('has the ten states per rod and a worked example', () => {
    expect(RODS).toHaveLength(10);
    expect(stateOf(0)).toEqual([{ upper: 0, lower: 0 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }]);
    expect(stateOf(7)[0]).toEqual({ upper: 1, lower: 2 });
    expect(stateOf(5)[0]).toEqual({ upper: 1, lower: 0 });
    expect(stateOf(4)[0]).toEqual({ upper: 0, lower: 4 });
    expect(valueOf(stateOf(999))).toBe(999);
    expect(valueOf(stateOf(25))).toBe(25);
  });

  it('stateOf throws RangeError outside 0..999 or for a non-integer', () => {
    for (const n of [-1, 1000, 0.5, NaN, Infinity, -Infinity]) expect(() => stateOf(n)).toThrow(RangeError);
  });

  it('applyMove rejects the documented cases and applies the documented ones', () => {
    const s0 = stateOf(0);
    expect(applyMove(s0, { rod: 0, bead: 'lower', direction: 'remove', count: 1 })).toEqual({ ok: false, code: 'out-of-range', state: s0 });
    expect(applyMove(stateOf(4), { rod: 0, bead: 'lower', direction: 'set', count: 1 }).ok).toBe(false);
    expect(applyMove(stateOf(5), { rod: 0, bead: 'upper', direction: 'set', count: 1 }).ok).toBe(false);
    expect(applyMove(s0, { rod: 0, bead: 'upper', direction: 'set', count: 2 }).ok).toBe(false);
    const r = applyMove(stateOf(3), { rod: 0, bead: 'upper', direction: 'set', count: 1 });
    expect(r.ok && valueOf(r.state)).toBe(8);
    const r2 = applyMove(stateOf(12), { rod: 1, bead: 'lower', direction: 'set', count: 2 });
    expect(r2.ok && valueOf(r2.state)).toBe(32);
  });

  it('clampCount cuts to the beads that can move and gives 0 when none can', () => {
    expect(clampCount(stateOf(3), { rod: 0, bead: 'lower', direction: 'set', count: 4 })).toBe(1);
    expect(clampCount(stateOf(3), { rod: 0, bead: 'lower', direction: 'remove', count: 4 })).toBe(3);
    expect(clampCount(stateOf(4), { rod: 0, bead: 'lower', direction: 'set', count: 1 })).toBe(0);
    expect(clampCount(stateOf(0), { rod: 0, bead: 'upper', direction: 'remove', count: 1 })).toBe(0);
    expect(clampCount(stateOf(0), { rod: 0, bead: 'upper', direction: 'set', count: 3 })).toBe(1);
    expect(clampCount(stateOf(0), { rod: 0, bead: 'lower', direction: 'set', count: 0 })).toBe(0);
  });
});

describe('A1: bead state and number are a bijection for 0..999 (Req 2.2, 2.3, 20.2)', () => {
  it('the independent table covers each of 0..999 exactly once', () => {
    expect(TABLE).toHaveLength(1000);
    expect(new Set(TABLE.map((e) => e.value)).size).toBe(1000);
    expect(TABLE.map((e) => e.value).sort((a, b) => a - b)).toEqual(Array.from({ length: 1000 }, (_, i) => i));
  });

  it('stateOf and valueOf agree with the table in both directions for every state', () => {
    const keys = new Set<string>();
    for (const { state, value } of TABLE) {
      expect(valueOf(state)).toBe(value);
      expect(stateOf(value)).toEqual(state);
      keys.add(JSON.stringify(stateOf(value)));
    }
    expect(keys.size).toBe(1000);
  });

  it('valueOf(stateOf(n)) = n and stateOf(valueOf(s)) = s', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 999 }), (n) => valueOf(stateOf(n)) === n));
    fc.assert(fc.property(arbState, (s) => JSON.stringify(stateOf(valueOf(s))) === JSON.stringify(s)));
  });

  it('every generated state has a value in 0..999 that the table maps back to it', () => {
    fc.assert(
      fc.property(arbState, (s) => {
        const v = valueOf(s);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(999);
        expect(TABLE[v] === undefined).toBe(false);
        expect(TABLE.find((e) => e.value === v)?.state).toEqual(s);
      }),
    );
  });
});

describe('A2: every move keeps the state in range (Req 2.1, 2.4, 2.5, 20.3)', () => {
  const inRange = (s: BeadState): boolean => s.length === 3 && s.every((r) => (r.upper === 0 || r.upper === 1) && Number.isInteger(r.lower) && r.lower >= 0 && r.lower <= 4);

  it('returns an in-range state or a rejection with the state unchanged, and never throws', () => {
    fc.assert(
      fc.property(arbState, arbAnyMove, (s, m) => {
        const before = JSON.stringify(s);
        const r = applyMove(s, m);
        expect(JSON.stringify(s)).toBe(before);
        expect(inRange(r.state)).toBe(true);
        if (!r.ok) {
          expect(r.code).toBe('out-of-range');
          expect(r.state).toBe(s);
        }
      }),
    );
  });

  it('matches an independent oracle for acceptance and the new state', () => {
    fc.assert(
      fc.property(arbState, arbValidMove, (s, m) => {
        const rod = s[m.rod];
        let expected: RodState | null;
        if (m.bead === 'upper') expected = m.count === 1 && (m.direction === 'set' ? rod.upper === 0 : rod.upper === 1) ? { upper: m.direction === 'set' ? 1 : 0, lower: rod.lower } : null;
        else {
          const lower = rod.lower + (m.direction === 'set' ? m.count : -m.count);
          expected = lower >= 0 && lower <= 4 ? { upper: rod.upper, lower: lower as RodState['lower'] } : null;
        }
        const r = applyMove(s, m);
        expect(r.ok).toBe(expected !== null);
        if (r.ok && expected) {
          expect(r.state[m.rod]).toEqual(expected);
          for (const other of [0, 1, 2] as const) if (other !== m.rod) expect(r.state[other]).toEqual(s[other]);
        }
      }),
    );
  });

  it('a Set changes the value by +count (lower) or +5 (upper), a Remove by the opposite, on the rod place value', () => {
    fc.assert(
      fc.property(arbState, arbValidMove, (s, m) => {
        const r = applyMove(s, m);
        if (!r.ok) return;
        const place = [1, 10, 100][m.rod] ?? 1;
        const step = (m.bead === 'upper' ? 5 : m.count) * (m.direction === 'set' ? 1 : -1);
        expect(valueOf(r.state) - valueOf(s)).toBe(step * place);
      }),
    );
  });

  it('clampCount is never above the request or the beads available, and a clamped move is always accepted', () => {
    fc.assert(
      fc.property(arbState, arbAnyMove, (s, m) => {
        const c = clampCount(s, m);
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(m.bead === 'upper' ? 1 : 4);
        if (c > 0) {
          expect(c).toBeLessThanOrEqual(Math.floor(m.count));
          expect(applyMove(s, { ...m, count: c }).ok).toBe(true);
        }
      }),
    );
  });
});

describe('A3: set then remove restores the state (Req 2.4, 2.6, 20.4)', () => {
  const inverse = (m: BeadMove): BeadMove => ({ ...m, direction: m.direction === 'set' ? 'remove' : 'set' });

  it('an accepted move is undone by the matching opposite move', () => {
    fc.assert(
      fc.property(arbState, arbValidMove, (s, m) => {
        const first = applyMove(s, m);
        if (!first.ok) return;
        const back = applyMove(first.state, inverse(m));
        expect(back.ok).toBe(true);
        expect(back.state).toEqual(s);
      }),
    );
  });

  it('holds for Set then Remove and for Remove then Set after clampCount', () => {
    fc.assert(
      fc.property(arbState, arbValidMove, (s, m) => {
        const c = clampCount(s, m);
        if (c === 0) return;
        const cm = { ...m, count: c };
        const first = applyMove(s, cm);
        expect(first.ok).toBe(true);
        const second = applyMove(first.state, inverse(cm));
        expect(second.ok).toBe(true);
        expect(second.state).toEqual(s);
        expect(valueOf(second.state)).toBe(valueOf(s));
      }),
    );
  });

  it('a rejected move leaves nothing to undo: the state is unchanged', () => {
    fc.assert(
      fc.property(arbState, arbValidMove, (s, m) => {
        const r = applyMove(s, m);
        if (r.ok) return;
        expect(r.state).toEqual(s);
      }),
    );
  });
});

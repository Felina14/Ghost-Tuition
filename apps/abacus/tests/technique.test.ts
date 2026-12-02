import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FINGER_BODY_PART, FINGER_NAME, HINTS, ROD_NAMES, rodLabel, wrongRodHint } from '../hints';
import { techniqueOf } from '../technique';
import type { Bead, BeadMove, Direction, Finger } from '../types';

const FINGERS: readonly Finger[] = ['thumb', 'index', 'other'];
const BEADS: readonly Bead[] = ['upper', 'lower'];
const DIRECTIONS: readonly Direction[] = ['set', 'remove'];

/** Hand-written reference (A8): the three authentic roles and the code of every wrong combination. */
const AUTHENTIC = new Set(['thumb|lower|set', 'index|lower|remove', 'index|upper|set', 'index|upper|remove']);
const wrongCode = (bead: Bead, direction: Direction): string => (bead === 'upper' ? 'wrong-finger-upper' : direction === 'set' ? 'wrong-finger-set' : 'wrong-finger-remove');

const move = (bead: Bead, direction: Direction, finger?: Finger): BeadMove => ({ rod: 0, bead, direction, count: bead === 'upper' ? 1 : 2, ...(finger !== undefined ? { finger } : {}) });

describe('technique table (A8)', () => {
  it('is ok for exactly the three authentic roles and a mistake with the right code for every other combination', () => {
    let ok = 0;
    for (const finger of FINGERS)
      for (const bead of BEADS)
        for (const direction of DIRECTIONS) {
          const r = techniqueOf(move(bead, direction, finger));
          const authentic = AUTHENTIC.has(`${finger}|${bead}|${direction}`);
          expect(r.ok, `${finger} ${bead} ${direction}`).toBe(authentic);
          if (r.ok) ok++;
          else {
            expect(r.code).toBe(wrongCode(bead, direction));
            expect(r.bodyPart).toBe(FINGER_BODY_PART[finger]);
            expect(r.actual).toBe(FINGER_NAME[finger]);
            expect(r.expected).toBe(bead === 'lower' && direction === 'set' ? 'thumb' : 'index finger');
            expect(r.hint.length).toBeGreaterThan(0);
          }
        }
    expect(ok).toBe(4); // thumb sets lower, index removes lower, index moves upper both ways = 3 roles, 4 combinations
  });

  it('gives the exact mistakes of requirements 8.2 to 8.4', () => {
    expect(techniqueOf(move('lower', 'remove', 'thumb'))).toEqual({
      ok: false,
      code: 'wrong-finger-remove',
      bodyPart: 'right thumb',
      expected: 'index finger',
      actual: 'thumb',
      hint: 'You used your thumb to remove. Use your index finger.',
    });
    expect(techniqueOf(move('lower', 'set', 'index'))).toEqual({
      ok: false,
      code: 'wrong-finger-set',
      bodyPart: 'right index finger',
      expected: 'thumb',
      actual: 'index finger',
      hint: 'Use your thumb to push the beads up.',
    });
    expect(techniqueOf(move('upper', 'set', 'thumb'))).toEqual({
      ok: false,
      code: 'wrong-finger-upper',
      bodyPart: 'right thumb',
      expected: 'index finger',
      actual: 'thumb',
      hint: 'Move the top bead with your index finger.',
    });
    const other = techniqueOf(move('upper', 'remove', 'other'));
    expect(other.ok).toBe(false);
    if (!other.ok) expect([other.bodyPart, other.actual]).toEqual(['right hand finger', 'other finger']);
  });

  it('never gives a technique mistake for a move with no finger (touch or keys)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...BEADS), fc.constantFrom(...DIRECTIONS), fc.integer({ min: 1, max: 4 }), fc.constantFrom(0, 1, 2), (bead, direction, count, rod) => {
        expect(techniqueOf({ rod, bead, direction, count })).toEqual({ ok: true });
      }),
    );
  });

  it('depends only on finger, bead and direction, not on rod or count, and is deterministic', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FINGERS), fc.constantFrom(...BEADS), fc.constantFrom(...DIRECTIONS), fc.constantFrom(0, 1, 2), fc.integer({ min: 1, max: 4 }), (finger, bead, direction, rod, count) => {
        const a = techniqueOf({ rod, bead, direction, count, finger });
        const b = techniqueOf({ rod: 0, bead, direction, count: 1, finger });
        expect(a).toEqual(b);
        expect(techniqueOf({ rod, bead, direction, count, finger })).toEqual(a);
      }),
    );
  });
});

describe('hints', () => {
  it('has the exact texts and names the correct finger, kindly and briefly', () => {
    expect(HINTS['wrong-value']).toBe('Try again.'); // the rule puts the values before it: "I expected 1 and saw 2. Try again."
    expect(HINTS['wrong-answer']).toBe('Not quite. Try the sum again in your head.');
    for (const text of [...Object.values(HINTS['wrong-finger-remove']), ...Object.values(HINTS['wrong-finger-set']), ...Object.values(HINTS['wrong-finger-upper'])]) {
      expect(text.length).toBeLessThanOrEqual(80);
      expect(/index finger|thumb/.test(text)).toBe(true);
    }
    expect(HINTS['wrong-finger-remove'].other).toContain('index finger');
  });

  it('names rods and builds the wrong-rod hint', () => {
    expect(ROD_NAMES).toEqual(['ones', 'tens', 'hundreds']);
    expect(rodLabel(0)).toBe('Rod 0: ones');
    expect(rodLabel(2)).toBe('Rod 2: hundreds');
    expect(wrongRodHint(1, 0, true)).toBe('Move your hand over the Tens column, in the middle.');
  });
});

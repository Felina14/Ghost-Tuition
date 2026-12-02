import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME_TRICK_LINE_MAX_WORDS } from '../constants';
import { pickTrick, TRICK_LINES, TRICKS, trickLine, wordCount, type Trick } from './tricks';

/** The brief's four tricks, written here, not read from the module. */
const FOUR: readonly Trick[] = ['spin', 'collapse', 'juggle', 'hat'];

describe('tricks (P8, P9)', () => {
  it('has exactly the four tricks of the brief', () => {
    expect([...TRICKS].sort()).toEqual([...FOUR].sort());
  });

  it('P8: each trick can be forced with an injected random source', () => {
    expect(FOUR.map((_, i) => pickTrick(() => (i + 0.5) / 4)).sort()).toEqual([...FOUR].sort());
    expect(pickTrick(() => 0)).toBe(TRICKS[0]);
    expect(pickTrick(() => 0.999999)).toBe(TRICKS[3]);
    expect(pickTrick(() => 1)).toBe(TRICKS[3]);
    expect(pickTrick(() => NaN)).toBe(TRICKS[0]);
  });

  it('P8: always one of the four, a pure function of the random value, and roughly even', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (r) => {
        const t = pickTrick(() => r);
        expect(FOUR).toContain(t);
        expect(pickTrick(() => r)).toBe(t);
        // Independent reference: the quarter of [0, 1) the value falls in.
        expect(t).toBe(TRICKS[Math.min(3, Math.floor(r * 4))]);
      }),
    );
    const counts = new Map<Trick, number>();
    for (let i = 0; i < 1000; i += 1) {
      const t = pickTrick(() => (i + 0.5) / 1000);
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    FOUR.forEach((t) => expect(counts.get(t) ?? 0).toBeGreaterThanOrEqual(150));
  });

  it('P9: every line of every trick has 1 to 8 words', () => {
    expect(HOME_TRICK_LINE_MAX_WORDS).toBe(8);
    for (const t of FOUR) {
      expect(TRICK_LINES[t].length).toBeGreaterThan(0);
      TRICK_LINES[t].forEach((line) => {
        const words = line.trim().split(/\s+/).length;
        expect(words, line).toBeGreaterThanOrEqual(1);
        expect(words, line).toBeLessThanOrEqual(8);
        expect(wordCount(line)).toBe(words);
      });
    }
  });

  it('P9: trickLine returns one of the trick\'s lines for any random value', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FOUR), fc.double({ min: 0, max: 1, noNaN: true }), (t, r) => {
        expect(TRICK_LINES[t]).toContain(trickLine(t, () => r));
      }),
    );
  });
});

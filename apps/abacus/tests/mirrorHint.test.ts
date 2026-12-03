import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { wrongRodHint } from '../hints';
import type { RodIndex } from '../types';

// camera-mirror-fix, task 4.5 (bug 3, defects 1.8, 1.9; P-M11): the "wrong rod" hint is built from the expected and the actual rod. It is never given when the
// hand is already over the expected rod, and it names the side the learner sees.

const rod = fc.constantFrom<RodIndex>(0, 1, 2);
const NAME = ['Ones', 'Tens', 'Hundreds'] as const;

describe('camera-mirror-fix: the wrong-rod hint', () => {
  // repro of (fixed by task 4.5) camera-mirror-fix 1.8 (P-M11)
  it('is not given when the hand is already over the expected rod', () => {
    for (const r of [0, 1, 2] as const) {
      expect(wrongRodHint(r, r, true)).toBeNull();
      expect(wrongRodHint(r, r, false)).toBeNull();
    }
  });

  it('P-M11: the hint exists exactly when the rods differ, names the expected column, and says its side as the learner sees it when the preview is mirrored', () => {
    fc.assert(
      fc.property(rod, fc.option(rod, { nil: null }), fc.boolean(), (expected, actual, mirrored) => {
        const hint = wrongRodHint(expected, actual, mirrored);
        if (actual === expected) {
          expect(hint).toBeNull();
          return;
        }
        expect(hint).not.toBeNull();
        const text = hint as string;
        expect(text).toContain(`the ${NAME[expected].toLowerCase()} rod`);
        // The learner's right is the ones side; with a mirrored preview that is the right of the screen.
        const side = expected === 0 ? 'on the right' : expected === 2 ? 'on the left' : 'in the middle';
        if (mirrored) expect(text).toContain(side);
        else expect(text).not.toMatch(/on the (left|right)|in the middle/);
        // It never names a different column.
        for (const other of NAME) if (other !== NAME[expected]) expect(text).not.toContain(other.toLowerCase());
      }),
    );
  });

  it('worked examples, mirrored and not', () => {
    expect(wrongRodHint(0, 1, true)).toBe('Use the ones rod, on the right.');
    expect(wrongRodHint(2, 0, true)).toBe('Use the hundreds rod, on the left.');
    expect(wrongRodHint(1, null, true)).toBe('Use the tens rod, in the middle.');
    expect(wrongRodHint(0, 2, false)).toBe('Use the ones rod.');
  });
});

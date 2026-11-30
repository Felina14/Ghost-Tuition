// @vitest-environment jsdom
// camera-mirror-fix, task 1.3 (P-M1, P-M2 as expected failures): a synthetic hand is converted by the real tracker converter, drawn by the real avatar in both
// preview settings, and the abacus picks its rod from the same raw x. It lives in the host `tests/` folder because it reads Skeleton internals and an App.
// Reproductions of camera-mirror-fix 1.1 and 1.4, normal tests now: the label is fixed (task 3.3) and the overlay is anchored at the wrist (task 4.2).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { rodAtRawX } from '../apps/abacus/layout';
import { SIDE_BORDER_TOLERANCE } from '../skeleton/constants';
import { sideOfRawX } from '../skeleton/tracker/convention';
import { requiredParts } from '../skeleton/tracker/confidence';
import { toLandmarkFrame } from '../skeleton/tracker/convert';
import { handResultOfSynthetic, mirrorArb, syntheticHand } from './arbitraries';
import { drawnFraction } from './fixtures/avatarDraw';

/** Draws one frame with the real avatar and returns the mean x of the learner skeleton, as a fraction of the learner canvas width, and the label the converter gave. */
function drawn(hand: ReturnType<typeof syntheticHand>, mirror: boolean): { fraction: number; label: string } {
  const frame = toLandmarkFrame({ t: 100, aspect: 4 / 3, declared: ['hands'], required: requiredParts(['hands'], ['right'], 'hand'), hands: handResultOfSynthetic(hand) });
  return { fraction: drawnFraction(frame, { mirror }), label: Object.keys(frame.hands ?? {}).join(',') };
}

describe('camera-mirror-fix: a hand at the learner\'s side is drawn, labelled and mapped to a rod consistently', () => {
  for (const mirror of [true, false]) {
    // repro of camera-mirror-fix 1.1, 1.4 (P-M1): right hand at the learner's right. Mirrored: right half of the overlay. Unmirrored: left half.
    it(`P-M1: a right hand at raw x 0.2 (preview mirrored: ${mirror}) is labelled right, drawn on the ${mirror ? 'right' : 'left'} and selects rod 0`, () => {
      const hand = syntheticHand('right', 0.2, 0.6);
      const { fraction, label } = drawn(hand, mirror);
      expect(label).toBe('right');
      expect(mirror ? fraction > 0.5 : fraction < 0.5).toBe(true);
      expect(rodAtRawX(hand.xRaw)).toBe(0);
    });

    // repro of camera-mirror-fix 1.1, 1.4 (P-M2): left hand at the learner's left. Mirrored: left half. Unmirrored: right half. Rod 2 (hundreds).
    it(`P-M2: a left hand at raw x 0.8 (preview mirrored: ${mirror}) is labelled left, drawn on the ${mirror ? 'left' : 'right'} and selects rod 2`, () => {
      const hand = syntheticHand('left', 0.8, 0.6);
      const { fraction, label } = drawn(hand, mirror);
      expect(label).toBe('left');
      expect(mirror ? fraction < 0.5 : fraction > 0.5).toBe(true);
      expect(rodAtRawX(hand.xRaw)).toBe(2);
    });
  }
});

// P-M3 (camera-mirror-fix 2.2, 2.3, 2.4, 2.7, 2.17): for any hand position the overlay side, the label and the rod agree, and the preview setting changes only
// where the overlay is drawn.
describe('P-M3: overlay side, label and rod always agree', () => {
  /** The learner's side of a real hand at raw x, from the convention written by hand: the image's left is the learner's right. */
  const realSide = (x: number): 'left' | 'right' => (x < 0.5 ? 'right' : 'left');
  // Hands away from the middle of the frame, where the side is decided. Zone edges at 1/3 and 2/3 are inside the middle band or its neighbours, so the rod
  // check below only runs outside the middle third.
  const decidedX = fc.double({ min: 0.03, max: 0.97, noNaN: true }).filter((x) => Math.abs(x - 0.5) >= SIDE_BORDER_TOLERANCE * 1.5);

  it('the label is the real side, the overlay is on the matching half of the displayed frame, and the mirror setting never changes the label', () => {
    fc.assert(
      fc.property(decidedX, fc.double({ min: 0.3, max: 0.8, noNaN: true }), mirrorArb, (x, y, mirror) => {
        const side = realSide(x);
        const hand = syntheticHand(side, x, y);
        const a = drawn(hand, mirror);
        const b = drawn(hand, !mirror);
        expect(a.label).toBe(side);
        expect(b.label).toBe(side); // the preview setting changes only the drawing
        expect(sideOfRawX(x)).toBe(side);
        // Mirrored: the learner's right is drawn on the right half. Unmirrored: it is drawn where the camera saw it, on the left half.
        const onRightHalf = (f: number): boolean => f > 0.5;
        expect(onRightHalf(drawn(hand, true).fraction)).toBe(side === 'right');
        expect(onRightHalf(drawn(hand, false).fraction)).toBe(side === 'left');
        expect(onRightHalf(a.fraction)).toBe(mirror ? side === 'right' : side === 'left');
      }),
    );
  });

  it('outside the middle third the rod is 0 for the learner\'s right and 2 for the learner\'s left, whatever the preview setting', () => {
    const outsideMiddle = fc.oneof(fc.double({ min: 0.03, max: 0.3, noNaN: true }), fc.double({ min: 0.7, max: 0.97, noNaN: true }));
    fc.assert(
      fc.property(outsideMiddle, mirrorArb, (x, mirror) => {
        const side = realSide(x);
        const hand = syntheticHand(side, x, 0.6);
        expect(drawn(hand, mirror).label).toBe(side);
        expect(rodAtRawX(x)).toBe(side === 'right' ? 0 : 2);
      }),
    );
  });
});

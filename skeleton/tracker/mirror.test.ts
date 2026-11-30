import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bodyFrame, handFrame, realLabel } from '../../tests/arbitraries';
import { HAND_LABEL_MIN_SCORE } from '../constants';
import { labelHands, toAnatomicalSide, type DetectedHand } from './hands';
import { mirrorForPreview, readSides } from './mirror';
import { normalise } from './normalise';

describe('P6 mirroring preserves anatomical sides', () => {
  it('raw frames: sides and landmark counts are unchanged, only x flips, input untouched', () => {
    fc.assert(
      fc.property(fc.oneof(bodyFrame, handFrame), (f) => {
        const before = structuredClone(f);
        const m = mirrorForPreview(f);
        expect(f).toEqual(before);
        expect(readSides(m)).toEqual(readSides(f));
        expect(m.hands?.left?.length).toBe(f.hands?.left?.length);
        expect(m.hands?.right?.length).toBe(f.hands?.right?.length);
        f.hands?.left?.forEach((p, i) => {
          expect(m.hands?.left?.[i]).toEqual({ ...p, x: 1 - p.x });
        });
        f.hands?.right?.forEach((p, i) => {
          expect(m.hands?.right?.[i]).toEqual({ ...p, x: 1 - p.x });
        });
        expect(m.t).toBe(f.t);
        expect(m.confidence).toBe(f.confidence);
      }),
    );
  });

  it('normalised frames keep the side of each hand in both modes', () => {
    fc.assert(
      fc.property(bodyFrame, handFrame, (b, h) => {
        for (const [f, mode] of [[b, 'body'], [h, 'hand']] as const) {
          const a = normalise(f, mode);
          const c = normalise(mirrorForPreview(f), mode);
          expect(a.ok).toBe(c.ok);
          if (a.ok && c.ok) expect(readSides(c.frame)).toEqual(readSides(a.frame));
        }
      }),
    );
  });
});

describe('toAnatomicalSide and labelHands', () => {
  const pts = Array.from({ length: 21 }, () => ({ x: 0.1, y: 0.2, z: 0.3 }));
  const hand = (label: 'Left' | 'Right', score: number): DetectedHand => ({ label, score, landmarks: pts });

  // camera-mirror-fix 3.3: rewritten. The old test pinned the swap ("Left" is the learner's right). The conversion now follows the one constant
  // HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT (false: the label names the learner's own hand), because Felina's real camera test showed the swap inverted a real
  // right hand. The expected sides are read from the constant, so a retest that flips it needs no change here.
  it('converts the label with the one constant: a real hand\'s label (`realLabel`) is that hand\'s own side', () => {
    expect(toAnatomicalSide(realLabel('right'))).toBe('right');
    expect(toAnatomicalSide(realLabel('left'))).toBe('left');
  });

  it('labels a clear hand and applies the score as visibility', () => {
    const h = labelHands([hand(realLabel('right'), 0.9)]);
    expect(h.left).toBeUndefined();
    expect(h.right).toHaveLength(21);
    expect(h.right?.[0]).toEqual({ x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 });
  });

  // Rewritten by hand-overlap-tracking task 4: two hands with the same label are both kept (placed by position), not both omitted.
  it('omits a lone low-score hand (boundary is inclusive) and keeps both hands of a duplicate label', () => {
    expect(labelHands([hand(realLabel('left'), HAND_LABEL_MIN_SCORE - 0.01)])).toEqual({});
    expect(labelHands([hand(realLabel('left'), HAND_LABEL_MIN_SCORE)]).left).toBeDefined();
    const dup = labelHands([hand('Left', 0.95), hand('Left', 0.95)]);
    expect(dup.left).toBeDefined();
    expect(dup.right).toBeDefined();
    const mixed = labelHands([hand('Left', 0.95), hand('Right', 0.95)]);
    expect(mixed.left).toBeDefined();
    expect(mixed.right).toBeDefined();
  });

  it('property: every output set is one of the detected hands, no hand is used twice, and a single hand gives at most one side', () => {
    const det = fc.record({ label: fc.constantFrom('Left' as const, 'Right' as const), score: fc.double({ min: 0, max: 1, noNaN: true }), landmarks: fc.constant(pts) });
    fc.assert(
      fc.property(fc.array(det, { maxLength: 4 }), (hs) => {
        const out = labelHands(hs);
        const sets = [out.left, out.right].filter((x) => x !== undefined);
        expect(sets.length).toBeLessThanOrEqual(Math.min(2, hs.length));
        if (hs.length === 1) expect(sets.length).toBeLessThanOrEqual(1);
        for (const set of sets) expect(set).toHaveLength(21);
      }),
    );
  });
});

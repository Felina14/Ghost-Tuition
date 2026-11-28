import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bodyFrame, handFrame } from '../../tests/arbitraries';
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

  it('swaps the label because the video is un-mirrored', () => {
    expect(toAnatomicalSide('Left')).toBe('right');
    expect(toAnatomicalSide('Right')).toBe('left');
  });

  it('labels a clear hand and applies the score as visibility', () => {
    const h = labelHands([hand('Left', 0.9)]);
    expect(h.left).toBeUndefined();
    expect(h.right).toHaveLength(21);
    expect(h.right?.[0]).toEqual({ x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 });
  });

  it('omits low-score hands (boundary is inclusive) and both hands of a duplicate label', () => {
    expect(labelHands([hand('Right', HAND_LABEL_MIN_SCORE - 0.01)])).toEqual({});
    expect(labelHands([hand('Right', HAND_LABEL_MIN_SCORE)]).left).toBeDefined();
    expect(labelHands([hand('Left', 0.95), hand('Left', 0.95)])).toEqual({});
    const mixed = labelHands([hand('Left', 0.95), hand('Right', 0.95)]);
    expect(mixed.left).toBeDefined();
    expect(mixed.right).toBeDefined();
  });

  it('property: never emits more than one set per side and never invents a side', () => {
    const det = fc.record({ label: fc.constantFrom('Left' as const, 'Right' as const), score: fc.double({ min: 0, max: 1, noNaN: true }), landmarks: fc.constant(pts) });
    fc.assert(
      fc.property(fc.array(det, { maxLength: 4 }), (hs) => {
        const out = labelHands(hs);
        const nLeft = hs.filter((h) => h.label === 'Left').length;
        const nRight = hs.filter((h) => h.label === 'Right').length;
        return (out.right === undefined || nLeft === 1) && (out.left === undefined || nRight === 1);
      }),
    );
  });
});

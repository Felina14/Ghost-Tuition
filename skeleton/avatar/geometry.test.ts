import { describe, expect, it } from 'vitest';
import { handResultOfSynthetic, syntheticHand, type SyntheticHand } from '../../tests/arbitraries';
import { requiredParts } from '../tracker/confidence';
import { toLandmarkFrame } from '../tracker/convert';
import { drawnFraction } from '../../tests/fixtures/avatarDraw';
import type { Landmark, LandmarkFrame, NormalisedFrame, Point3 } from '../types/frame';
import { placedHands, skeletonGeometry } from './geometry';

// camera-mirror-fix, task 1.3 (bug 1): in hand mode normalisation removes position, so a hand is drawn at a fixed slot chosen by its label
// (`HAND_SLOT`), not where it is in the picture. Expected failures until task 4.2, normal tests since (the overlay is anchored at the wrist's displayed x).

const withVisibility = (h: SyntheticHand): Landmark[] => h.landmarks.map((p) => ({ ...p, visibility: 1 }));
/** A raw frame with the hand stored under `key`, whatever side the hand really is (to simulate a wrong label). */
function rawFrameWith(key: 'left' | 'right', h: SyntheticHand): LandmarkFrame {
  const part = { detected: false, confidence: 0 };
  return {
    t: 0, aspect: 4 / 3, confidence: 1, lowConfidence: false,
    parts: { leftShoulder: part, rightShoulder: part, head: part, leftHand: { detected: key === 'left', confidence: 1 }, rightHand: { detected: key === 'right', confidence: 1 } },
    hands: { [key]: withVisibility(h) },
  };
}

describe('camera-mirror-fix: the hand overlay follows the hand (hand mode)', () => {
  // repro of camera-mirror-fix 1.1 (fixed by task 3.3): a real right hand at the learner's right (raw x 0.2, so the right of the mirrored preview), through
  // the real converter and the real avatar.
  it('a real right hand at raw x 0.2 is drawn in the right half of the mirrored overlay', () => {
    const frame = toLandmarkFrame({ t: 100, aspect: 4 / 3, declared: ['hands'], required: requiredParts(['hands'], ['right'], 'hand'), hands: handResultOfSynthetic(syntheticHand('right', 0.2, 0.6)) });
    expect(drawnFraction(frame, { mirror: true })).toBeGreaterThan(0.5);
  });

  // repro of camera-mirror-fix 1.2 (fixed by task 4.2): even with the wrong label, the hand is drawn where it is. A hand at raw x 0.2 is at the right of the
  // mirrored preview.
  it('a hand at raw x 0.2 is drawn in the right half even when it carries the label `left`', () => {
    expect(drawnFraction(rawFrameWith('left', syntheticHand('right', 0.2, 0.6)), { mirror: true })).toBeGreaterThan(0.5);
  });

  // repro of camera-mirror-fix 1.2 (fixed by task 4.2): a hand at raw x 0.8 labelled `right` is at the left of the mirrored preview.
  it('a hand at raw x 0.8 is drawn in the left half even when it carries the label `right`', () => {
    expect(drawnFraction(rawFrameWith('right', syntheticHand('left', 0.8, 0.6)), { mirror: true })).toBeLessThan(0.5);
  });

  it('the hand is drawn around its own wrist, so the mirror setting moves it to the opposite half', () => {
    for (const [side, x] of [['right', 0.2], ['left', 0.8]] as const) {
      const raw = rawFrameWith(side, syntheticHand(side, x, 0.6));
      const mirrored = drawnFraction(raw, { mirror: true });
      const plain = drawnFraction(raw, { mirror: false });
      expect(mirrored + plain).toBeCloseTo(1, 1); // the two drawings are mirror images of each other, within the hand's own shape
    }
  });

  it('a hand follows the wrist across the frame, in order', () => {
    const xs = [0.1, 0.3, 0.5, 0.7, 0.9].map((x) => drawnFraction(rawFrameWith('right', syntheticHand('right', x, 0.6)), { mirror: false }));
    for (let i = 1; i < xs.length; i++) expect(xs[i] as number).toBeGreaterThan(xs[i - 1] as number);
  });

  it('anchors move a hand in hand mode and are ignored in body mode', () => {
    const hand: NormalisedFrame = { mode: 'hand', t: 0, confidence: 1, hands: { right: Array.from({ length: 21 }, (_, i) => ({ x: i * 0.01, y: -i * 0.05, z: 0 })) } };
    const centre = (g: ReturnType<typeof skeletonGeometry>): number => g.joints.reduce((s, p) => s + p.x, 0) / g.joints.length;
    expect(centre(skeletonGeometry(hand, { right: 1 })) - centre(skeletonGeometry(hand, { right: 0 }))).toBeCloseTo(1, 9);
    expect(placedHands(hand, { right: -1 })[0]?.[0]?.x).toBeCloseTo(-1, 9);
    expect(placedHands(hand)[0]?.[0]?.x).toBeCloseTo(2.4, 9); // no anchor: the old slot
    const body: NormalisedFrame = { mode: 'body', t: 0, confidence: 1, pose: Array.from({ length: 33 }, (_, i) => ({ x: i / 10, y: i / 20, z: 0 })), hands: { right: hand.mode === 'hand' ? (hand.hands.right as Point3[]) : [] } };
    expect(skeletonGeometry(body, { right: 5 })).toEqual(skeletonGeometry(body));
    expect(placedHands(body, { right: 5 })).toEqual(placedHands(body));
  });
});

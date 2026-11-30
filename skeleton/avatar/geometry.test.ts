import { describe, expect, it } from 'vitest';
import { handResultOfSynthetic, syntheticHand, type SyntheticHand } from '../../tests/arbitraries';
import { requiredParts } from '../tracker/confidence';
import { toLandmarkFrame } from '../tracker/convert';
import { mirrorForPreview } from '../tracker/mirror';
import { normalise } from '../tracker/normalise';
import type { LandmarkFrame, Landmark } from '../types/frame';
import { skeletonGeometry } from './geometry';

// camera-mirror-fix, task 1.3 (bug 1): in hand mode normalisation removes position, so a hand is drawn at a fixed slot chosen by its label
// (`HAND_SLOT`), not where it is in the picture. Expected failures until task 4.2 (the overlay is anchored at the wrist's displayed x).

/** Mean x of every joint of the drawn hand skeleton, in view units: 0 is the middle of the learner area, positive is the right half. */
function drawnCentreX(raw: LandmarkFrame, mirrored: boolean): number {
  const preview = mirrored ? mirrorForPreview(raw) : raw;
  const n = normalise(preview, 'hand');
  if (!n.ok) throw new Error('the synthetic hand must normalise');
  const joints = skeletonGeometry(n.frame).joints;
  expect(joints.length).toBeGreaterThan(0);
  return joints.reduce((s, p) => s + p.x, 0) / joints.length;
}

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
  // repro of camera-mirror-fix 1.1, fixed by task 3.3 (the label): a real right hand at the learner's right (raw x 0.2, so the right of the mirrored preview), through the real converter.
  it('a real right hand at raw x 0.2 is drawn in the right half of the mirrored overlay', () => {
    const frame = toLandmarkFrame({ t: 100, aspect: 4 / 3, declared: ['hands'], required: requiredParts(['hands'], ['right'], 'hand'), hands: handResultOfSynthetic(syntheticHand('right', 0.2, 0.6)) });
    expect(drawnCentreX(frame, true)).toBeGreaterThan(0);
  });

  // repro of camera-mirror-fix 1.2: even with the wrong label, the hand must be drawn where it is. A hand at raw x 0.2 is at the right of the mirrored preview.
  it.fails('a hand at raw x 0.2 is drawn in the right half even when it carries the label `left`', () => {
    expect(drawnCentreX(rawFrameWith('left', syntheticHand('right', 0.2, 0.6)), true)).toBeGreaterThan(0);
  });

  // repro of camera-mirror-fix 1.2: the same for a hand at raw x 0.8 labelled `right`: it is at the left of the mirrored preview.
  it.fails('a hand at raw x 0.8 is drawn in the left half even when it carries the label `right`', () => {
    expect(drawnCentreX(rawFrameWith('right', syntheticHand('left', 0.8, 0.6)), true)).toBeLessThan(0);
  });
});

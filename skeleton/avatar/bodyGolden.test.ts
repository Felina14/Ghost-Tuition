import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { placedHands, skeletonGeometry } from './geometry';

// camera-mirror-fix, task 2.3 (clause 3.4, P-M18): the body-mode overlay (used by the sign app, with pose and hands) is byte-identical after the hand-mode overlay
// change in task 4.2. The fixture in tests/fixtures/bodyGeometry.golden.json is today's output for the frame built below. It is never rewritten by the test: a changed
// fixture in a review means the body-mode overlay changed, which this spec does not allow.

const GOLDEN = join(import.meta.dirname, '../../tests/fixtures/bodyGeometry.golden.json');

/** A fixed body-mode frame: 33 pose points from a formula, shoulders at x -0.5 and 0.5, and two 21-point hands near the wrists. */
function frame(): NormalisedFrame {
  const pose: Point3[] = Array.from({ length: 33 }, (_, i) => ({ x: ((i * 7) % 11) / 5 - 1, y: ((i * 5) % 13) / 4 - 1, z: ((i * 3) % 7) / 20 }));
  pose[11] = { x: 0.5, y: 0, z: 0 };
  pose[12] = { x: -0.5, y: 0, z: 0 };
  const hand = (cx: number): Point3[] => Array.from({ length: 21 }, (_, i) => ({ x: cx + ((i % 5) - 2) * 0.1, y: 1.2 - Math.floor(i / 5) * 0.12, z: 0 }));
  return { mode: 'body', t: 0, confidence: 1, pose, hands: { left: hand(0.9), right: hand(-0.9) } };
}

/** Rounds to 9 places so a different platform's floating point does not matter. */
const round = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e9) / 1e9 : x)));

describe('camera-mirror-fix preservation: body-mode overlay geometry', () => {
  it('equals the golden fixture written from the output before the fix', () => {
    const out = round({ geometry: skeletonGeometry(frame()), placed: placedHands(frame()) });
    expect(out).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
  });

  it('draws the hands where the pose carries them (no slot is added in body mode)', () => {
    const f = frame();
    const placed = placedHands(f);
    expect(placed).toHaveLength(2);
    expect(round(placed[0])).toEqual(round(f.hands?.left));
    expect(round(placed[1])).toEqual(round(f.hands?.right));
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POSE_TOLERANCE, UNCERTAIN_MARGIN } from '../constants';
import { frameOf, randomFrame } from '../../tests/sequences';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { comparePose } from './pose';
import type { PartSpec } from './landmarks';

const hand: PartSpec = { name: 'right hand', source: 'pose', indices: [0] };
const at = (x: number): NormalisedFrame => frameOf([{ x, y: 0, z: 0 }]);

// P21
describe('P21 a frame compared with itself matches', () => {
  it('holds for body frames and any tolerance >= 0', () => {
    fc.assert(
      fc.property(randomFrame(6), fc.double({ min: 0, max: 1, noNaN: true }), (f, tol) => {
        const r = comparePose(f, f, { parts: [{ name: 'a', source: 'pose', indices: [0, 1, 2] }, { name: 'b', source: 'pose', indices: [3, 4, 5], tolerance: tol }] });
        return r.status === 'match' && r.parts.every((p) => p.distance === 0);
      }),
    );
  });
  it('holds for hand-mode frames', () => {
    const pts: Point3[] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0.2 }];
    const f: NormalisedFrame = { mode: 'hand', t: 0, confidence: 1, hands: { left: pts } };
    expect(comparePose(f, f, { parts: [{ name: 'left hand', source: 'leftHand', indices: [0, 1] }] }).status).toBe('match');
  });
});

describe('comparePose boundaries', () => {
  const tol = DEFAULT_POSE_TOLERANCE;
  const cfg = { parts: [hand] };

  it('at the tolerance is a match', () => {
    expect(comparePose(at(tol), at(0), cfg).status).toBe('match');
  });
  it('just past the tolerance is uncertain', () => {
    expect(comparePose(at(tol + 1e-6), at(0), cfg).status).toBe('uncertain');
  });
  it('at tolerance plus margin is uncertain', () => {
    expect(comparePose(at(tol + UNCERTAIN_MARGIN), at(0), cfg).status).toBe('uncertain');
  });
  it('just past the margin is a mismatch naming part, expected and actual', () => {
    const r = comparePose(at(tol + UNCERTAIN_MARGIN + 1e-6), at(0), cfg);
    expect(r.status).toBe('mismatch');
    expect(r.mismatches).toHaveLength(1);
    expect(r.mismatches[0]).toMatchObject({ part: 'right hand', expected: '(0.00, 0.00, 0.00)', actual: '(0.40, 0.00, 0.00)' });
    expect(r.parts[0]?.distance).toBeCloseTo(0.4, 5);
  });
  it('per-part tolerance overrides the default; a mismatch wins over uncertain', () => {
    const r = comparePose(at(0.5), at(0), { parts: [{ ...hand, tolerance: 0.5 }] });
    expect(r.status).toBe('match');
    const two = comparePose(frameOf([{ x: 0.35, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]), frameOf([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]), {
      parts: [{ name: 'a', source: 'pose', indices: [0] }, { name: 'b', source: 'pose', indices: [1] }],
    });
    expect(two.parts.map((p) => p.verdict)).toEqual(['uncertain', 'mismatch']);
    expect(two.status).toBe('mismatch');
  });
  it('missing landmarks or no parts are uncertain, never a mismatch', () => {
    expect(comparePose(at(0), at(0), { parts: [{ name: 'x', source: 'face', indices: [0] }] }).status).toBe('uncertain');
    expect(comparePose(at(0), at(0), { parts: [{ name: 'x', source: 'pose', indices: [5] }] }).status).toBe('uncertain');
    expect(comparePose(at(0), at(0), { parts: [] }).status).toBe('uncertain');
  });
});

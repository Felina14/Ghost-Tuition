import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CONFIDENCE_THRESHOLD } from '../constants';
import type { PartStatus, RequiredPartName } from '../types/frame';
import { frameConfidence, isLowConfidence, requiredParts } from './confidence';

const NAMES: readonly RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];

describe('requiredParts', () => {
  it('derives parts from declared landmarkers, required hands and mode', () => {
    expect(requiredParts(['pose', 'face', 'hands'], undefined, 'body')).toEqual(['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand']);
    expect(requiredParts(['pose'], undefined, 'body')).toEqual(['leftShoulder', 'rightShoulder']);
    expect(requiredParts(['hands'], ['right'], 'hand')).toEqual(['rightHand']);
    expect(requiredParts(['pose', 'hands'], undefined, 'hand')).toEqual(['leftHand', 'rightHand']);
    expect(requiredParts([], undefined, 'body')).toEqual([]);
  });
});

describe('frameConfidence', () => {
  it('is the minimum over required parts, clamped, and 0 with none', () => {
    const parts = Object.fromEntries(NAMES.map((n) => [n, { detected: true, confidence: 0.9 }])) as Record<RequiredPartName, PartStatus>;
    expect(frameConfidence(parts, [])).toBe(0);
    expect(frameConfidence({ ...parts, head: { detected: true, confidence: 0.4 } }, ['leftShoulder', 'head'])).toBe(0.4);
    expect(frameConfidence({ ...parts, head: { detected: false, confidence: 0.9 } }, ['head'])).toBe(0);
    expect(frameConfidence({ ...parts, head: { detected: true, confidence: 7 } }, ['head'])).toBe(1);
    expect(frameConfidence({ ...parts, head: { detected: true, confidence: -3 } }, ['head'])).toBe(0);
  });

  it('property: result is in 0..1 and equals the clamped minimum over required parts', () => {
    const status = fc.record({ detected: fc.boolean(), confidence: fc.double({ min: -2, max: 3, noNaN: true }) });
    fc.assert(
      fc.property(fc.tuple(status, status, status, status, status), fc.subarray([...NAMES], { minLength: 1 }), (ps, req) => {
        const parts = Object.fromEntries(NAMES.map((n, i) => [n, ps[i]])) as Record<RequiredPartName, PartStatus>;
        const expected = Math.min(...req.map((n) => (parts[n].detected ? Math.min(1, Math.max(0, parts[n].confidence)) : 0)));
        const got = frameConfidence(parts, req);
        return got >= 0 && got <= 1 && got === expected;
      }),
    );
  });
});

// P26: confidence boundary.
describe('P26 confidence boundary', () => {
  it('equal to the threshold is not low; below is low; above is not low', () => {
    expect(isLowConfidence(CONFIDENCE_THRESHOLD)).toBe(false);
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ min: 0, max: 1, noNaN: true }),
          fc.constantFrom(CONFIDENCE_THRESHOLD, Math.fround(CONFIDENCE_THRESHOLD) - 1e-9, CONFIDENCE_THRESHOLD + 1e-9),
          fc.double({ min: CONFIDENCE_THRESHOLD - 1e-6, max: CONFIDENCE_THRESHOLD + 1e-6, noNaN: true }),
        ),
        (c) => isLowConfidence(c) === c < CONFIDENCE_THRESHOLD && (c !== CONFIDENCE_THRESHOLD || !isLowConfidence(c)),
      ),
    );
  });

  it('end to end: a frame whose only required part sits exactly at the threshold is not low', () => {
    const parts = Object.fromEntries(NAMES.map((n) => [n, { detected: true, confidence: CONFIDENCE_THRESHOLD }])) as Record<RequiredPartName, PartStatus>;
    expect(isLowConfidence(frameConfidence(parts, ['head']))).toBe(false);
  });
});

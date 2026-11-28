import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LandmarkerName, NormalisationMode, RequiredPartName, Side } from '../types/frame';
import { requiredParts } from './confidence';

describe('requiredParts with a pen hand (Req 3.8, 3.9)', () => {
  it('adds the pen hand when hands are declared and requiredHands leaves it out', () => {
    expect(requiredParts(['pose', 'hands'], ['left'], 'body', 'right')).toEqual(['leftShoulder', 'rightShoulder', 'leftHand', 'rightHand']);
    expect(requiredParts(['hands'], ['right'], 'hand', 'left')).toEqual(['leftHand', 'rightHand']);
  });

  it('does not change the result when the pen hand is already required, or no pen hand is given', () => {
    expect(requiredParts(['hands'], ['left'], 'hand', 'left')).toEqual(['leftHand']);
    expect(requiredParts(['hands'], undefined, 'hand', 'right')).toEqual(['leftHand', 'rightHand']);
    expect(requiredParts(['hands'], ['left'], 'hand')).toEqual(['leftHand']);
  });

  it('adds nothing when hands are not declared', () => {
    expect(requiredParts(['pose'], undefined, 'body', 'right')).toEqual(['leftShoulder', 'rightShoulder']);
  });

  it('property: the pen hand is always required with hands declared, nothing else changes, and no part is listed twice', () => {
    const sides = fc.subarray<Side>(['left', 'right']);
    fc.assert(
      fc.property(fc.subarray<LandmarkerName>(['pose', 'hands', 'face']), fc.option(sides, { nil: undefined }), fc.constantFrom<NormalisationMode>('body', 'hand'), fc.constantFrom<Side>('left', 'right'), (lm, rh, mode, pen) => {
        const without = requiredParts(lm, rh, mode);
        const withPen = requiredParts(lm, rh, mode, pen);
        const penPart: RequiredPartName = pen === 'left' ? 'leftHand' : 'rightHand';
        expect(new Set(withPen).size).toBe(withPen.length);
        if (lm.includes('hands')) expect(withPen).toContain(penPart);
        else expect(withPen).toEqual(without);
        expect(withPen.filter((p) => p !== penPart)).toEqual(without.filter((p) => p !== penPart));
      }),
    );
  });
});

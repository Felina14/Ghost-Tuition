import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LandmarkerName, NormalisationMode, RequiredPartName, Side } from '../types/frame';
import { requiredPartsForItem } from './requiredForItem';

// first-run-fixes P-F6: the Required_Parts of an item, against a reference written here (not the implementation's own helper).

function reference(landmarkers: readonly LandmarkerName[], manifestHands: readonly Side[] | undefined, itemHands: readonly Side[] | undefined, mode: NormalisationMode, pen: Side | undefined): RequiredPartName[] {
  const out: RequiredPartName[] = [];
  if (landmarkers.includes('pose') && mode === 'body') out.push('leftShoulder', 'rightShoulder');
  if (landmarkers.includes('face')) out.push('head');
  if (landmarkers.includes('hands')) {
    const hands = itemHands ?? manifestHands ?? ['left', 'right'];
    if (hands.includes('left') || pen === 'left') out.push('leftHand');
    if (hands.includes('right') || pen === 'right') out.push('rightHand');
  }
  return out;
}

const landmarkers = fc.subarray(['pose', 'hands', 'face'] as const);
const hands = fc.option(fc.subarray(['left', 'right'] as const, { minLength: 1 }), { nil: undefined });
const mode = fc.constantFrom<NormalisationMode>('body', 'hand');
const pen = fc.option(fc.constantFrom<Side>('left', 'right'), { nil: undefined });

describe('P-F6 requiredPartsForItem', () => {
  it('equals the reference for any landmarkers, manifest hands, item hands, mode and pen hand', () => {
    fc.assert(
      fc.property(landmarkers, hands, hands, mode, pen, (lm, mh, ih, m, p) => {
        const manifest = { landmarkers: lm, normalisation: m, ...(mh ? { requiredHands: mh } : {}) };
        const item = ih ? { requiredHands: ih } : {};
        expect(requiredPartsForItem(manifest, item, p)).toEqual(reference(lm, mh, ih, m, p));
      }),
    );
  });

  it('an item with no list of its own, or no item at all, gives the manifest result', () => {
    fc.assert(
      fc.property(landmarkers, hands, mode, pen, (lm, mh, m, p) => {
        const manifest = { landmarkers: lm, normalisation: m, ...(mh ? { requiredHands: mh } : {}) };
        const expected = reference(lm, mh, undefined, m, p);
        expect(requiredPartsForItem(manifest, {}, p)).toEqual(expected);
        expect(requiredPartsForItem(manifest, null, p)).toEqual(expected);
        expect(requiredPartsForItem(manifest, undefined, p)).toEqual(expected);
      }),
    );
  });

  it('an item list replaces the manifest list: a one-handed item needs one hand, a two-handed item needs both', () => {
    const manifest = { landmarkers: ['pose', 'hands', 'face'] as LandmarkerName[], normalisation: 'body' as const, requiredHands: ['right' as const] };
    expect(requiredPartsForItem(manifest, { requiredHands: ['left'] })).toEqual(['leftShoulder', 'rightShoulder', 'head', 'leftHand']);
    expect(requiredPartsForItem(manifest, { requiredHands: ['left', 'right'] })).toEqual(['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand']);
    expect(requiredPartsForItem(manifest, {})).toEqual(['leftShoulder', 'rightShoulder', 'head', 'rightHand']);
  });
});

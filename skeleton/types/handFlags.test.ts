import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HandFlag, HandFlags, LandmarkFrame, NormalisedFrame, PartStatus } from './frame';
import { hasHandFlags } from './handFlags';
import type { Checker, CheckResult, UnseenFeature } from './judging';

// hand-overlap-tracking, task 3.2: the new optional fields are additive. Most of this file is compile-time (tsc covers tests).
describe('hand flag types', () => {
  it('hasHandFlags is true exactly when a side is flagged', () => {
    const flag = fc.constantFrom<HandFlag>('held', 'overlap', 'duplicate-label');
    fc.assert(
      fc.property(fc.option(flag, { nil: undefined }), fc.option(flag, { nil: undefined }), (left, right) => {
        const flags: HandFlags = { ...(left ? { left } : {}), ...(right ? { right } : {}) };
        expect(hasHandFlags({ handFlags: flags })).toBe(left !== undefined || right !== undefined);
      }),
    );
    expect(hasHandFlags({})).toBe(false);
    expect(hasHandFlags({ handFlags: {} })).toBe(false);
  });

  it('every new field is optional, so frames built without them still type-check and stay equal', () => {
    const part: PartStatus = { detected: true, confidence: 0.9 };
    const held: PartStatus = { detected: true, confidence: 0.9, held: true };
    const raw: LandmarkFrame = {
      t: 0, aspect: 1, confidence: 0.9, lowConfidence: false,
      parts: { leftShoulder: part, rightShoulder: part, head: part, leftHand: held, rightHand: part },
      handFlags: { left: 'held' },
    };
    const body: NormalisedFrame = { mode: 'body', t: 0, confidence: 0.9, pose: [], poseVisibility: [0.9], handFlags: { right: 'overlap' } };
    const hand: NormalisedFrame = { mode: 'hand', t: 0, confidence: 0.9, hands: {}, handFlags: { left: 'duplicate-label' } };
    const plain: NormalisedFrame = { mode: 'hand', t: 0, confidence: 0.9, hands: {} };
    expect([hasHandFlags(raw), hasHandFlags(body), hasHandFlags(hand), hasHandFlags(plain)]).toEqual([true, true, true, false]);
    expect('handFlags' in plain).toBe(false);
  });

  it('lets a result carry unseen features only when uncertain, and a checker declare occlusionAware', () => {
    const unseen: UnseenFeature[] = [{ feature: 'handshape-right', bodyPart: 'right hand' }];
    const uncertain: CheckResult = { status: 'uncertain', unseen };
    const plainUncertain: CheckResult = { status: 'uncertain' };
    const aware: Checker<null> = { occlusionAware: true, check: () => uncertain };
    const unaware: Checker<null> = { check: () => plainUncertain };
    expect(aware.check([], null)).toEqual({ status: 'uncertain', unseen });
    expect(unaware.occlusionAware).toBeUndefined();
    // @ts-expect-error `unseen` is only allowed on an uncertain result
    const bad: CheckResult = { status: 'correct', unseen };
    expect(bad.status).toBe('correct');
  });
});

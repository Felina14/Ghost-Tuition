import { describe, expect, it } from 'vitest';
import { HAND_HOLD_MS, HAND_OVERLAP_SETTLE_MS, NO_HANDS, handResultOf, poseWithWrists } from '../../tests/fixtures/handTestSupport';
import { realLabel } from '../../tests/arbitraries';
import type { LandmarkerName } from '../types/frame';
import { requiredParts } from './confidence';
import { createFrameConverter, toLandmarkFrame, EMPTY_HAND_TRACK, convertFrame } from './convert';

// hand-overlap-tracking, task 4.4: held parts, hand flags, the settle rule and the per-stream converter.
const HANDS: LandmarkerName[] = ['hands'];
const base = { aspect: 4 / 3, declared: HANDS, required: requiredParts(HANDS, undefined, 'hand') };
// Real labels (camera-mirror-fix 3.3): the learner's left hand is on the image's right (large x), the right hand on its left.
const apart = handResultOf({ label: realLabel('left'), score: 0.95, x: 0.6 }, { label: realLabel('right'), score: 0.95, x: 0.1 });
const overlapping = handResultOf({ label: realLabel('right'), score: 0.95, x: 0.5 }, { label: realLabel('left'), score: 0.95, x: 0.52 });

describe('createFrameConverter', () => {
  it('holds a missing hand for HAND_HOLD_MS, marks the part held and counts it as detected', () => {
    const convert = createFrameConverter();
    const live = convert({ ...base, t: 1000, hands: apart });
    const held = convert({ ...base, t: 1000 + HAND_HOLD_MS - 1, hands: handResultOf({ label: realLabel('right'), score: 0.95, x: 0.1 }) });
    expect(held.hands?.left).toEqual(live.hands?.left);
    expect(held.parts.leftHand).toEqual({ detected: true, confidence: 0.95, held: true });
    expect(held.parts.rightHand.held).toBeUndefined();
    expect(held.handFlags).toEqual({ left: 'held' });
    expect(held.lowConfidence).toBe(false);
    const gone = convert({ ...base, t: 1000 + HAND_HOLD_MS, hands: handResultOf({ label: realLabel('right'), score: 0.95, x: 0.1 }) });
    expect(gone.hands?.left).toBeUndefined();
    expect(gone.parts.leftHand).toEqual({ detected: false, confidence: 0 });
    expect(gone.handFlags).toBeUndefined();
  });

  it('holds when the detector returned nothing at all, and when it threw (no result)', () => {
    const convert = createFrameConverter();
    convert({ ...base, t: 0, hands: apart });
    expect(convert({ ...base, t: 33, hands: NO_HANDS }).parts.leftHand.held).toBe(true);
    expect(convert({ ...base, t: 66 }).parts.rightHand.held).toBe(true);
  });

  it('a frame without any flagged hand is identical to the stateless conversion', () => {
    const convert = createFrameConverter();
    const input = { ...base, t: 500, hands: apart };
    expect(convert(input)).toEqual(toLandmarkFrame(input));
    expect(convert(input).handFlags).toBeUndefined();
  });

  it('two converters do not share state', () => {
    const a = createFrameConverter();
    const b = createFrameConverter();
    a({ ...base, t: 0, hands: apart });
    expect(b({ ...base, t: 33, hands: NO_HANDS }).hands).toBeUndefined();
  });

  it('keeps the overlap flag for HAND_OVERLAP_SETTLE_MS after the last overlapping frame, and not longer', () => {
    const convert = createFrameConverter();
    expect(convert({ ...base, t: 1000, hands: overlapping }).handFlags).toEqual({ left: 'overlap', right: 'overlap' });
    const inside = convert({ ...base, t: 1000 + HAND_OVERLAP_SETTLE_MS - 1, hands: apart });
    expect(inside.handFlags).toEqual({ left: 'overlap', right: 'overlap' });
    const edge = convert({ ...base, t: 1000 + HAND_OVERLAP_SETTLE_MS, hands: apart });
    expect(edge.handFlags).toBeUndefined();
  });

  it('the settle time counts from the last overlapping frame, not from settled frames', () => {
    const convert = createFrameConverter();
    convert({ ...base, t: 0, hands: overlapping });
    convert({ ...base, t: 60, hands: apart }); // settled flag, not a new overlap
    expect(convert({ ...base, t: HAND_OVERLAP_SETTLE_MS, hands: apart }).handFlags).toBeUndefined();
  });

  it('uses the previous frame to place a hand whose label flips', () => {
    const convert = createFrameConverter();
    convert({ ...base, t: 0, hands: apart });
    // Only one hand is seen, with the label that would put it on the other side.
    const f = convert({ ...base, t: 33, hands: handResultOf({ label: realLabel('left'), score: 0.95, x: 0.12 }) });
    expect(f.hands?.right?.[0]?.x).toBeCloseTo(0.12, 9); // continuity: this is the hand that was at x = 0.1 (anatomical right)
    expect(f.hands?.left?.[0]?.x).toBeCloseTo(0.6, 9); // the other hand is held
  });

  it('uses pose wrists, and ignores wrists below the confidence threshold', () => {
    const declared: LandmarkerName[] = ['pose', 'hands'];
    const required = requiredParts(declared, undefined, 'body');
    const two = handResultOf({ label: 'Left', score: 0.9, x: 0.3 }, { label: 'Left', score: 0.9, x: 0.7 });
    const withPose = toLandmarkFrame({ t: 0, aspect: 1, declared, required, hands: two, pose: poseWithWrists({ left: { x: 0.3, y: 0.5 }, right: { x: 0.7, y: 0.5 } }) });
    expect(withPose.hands?.left?.[0]?.x).toBeCloseTo(0.3, 9); // pose says the hand at 0.3 is the anatomical left
    const faint = toLandmarkFrame({ t: 0, aspect: 1, declared, required, hands: two, pose: poseWithWrists({ left: { x: 0.3, y: 0.5 }, right: { x: 0.7, y: 0.5 } }, 0.2) });
    expect(faint.hands?.left?.[0]?.x).toBeCloseTo(0.7, 9); // no usable wrists: horizontal order
  });

  it('convertFrame returns the next state without keeping it', () => {
    const a = convertFrame({ ...base, t: 0, hands: apart }, EMPTY_HAND_TRACK);
    expect(a.state.hold.left?.t).toBe(0);
    expect(EMPTY_HAND_TRACK.hold).toEqual({});
  });

  it('does nothing for hands when the hands landmarker is not declared', () => {
    const convert = createFrameConverter();
    const f = convert({ ...base, declared: ['pose'], t: 0, hands: apart });
    expect(f.hands).toBeUndefined();
    expect(f.handFlags).toBeUndefined();
  });
});

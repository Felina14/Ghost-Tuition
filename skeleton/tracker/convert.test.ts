import { describe, expect, it } from 'vitest';
import { CONFIDENCE_THRESHOLD, HAND_LABEL_MIN_SCORE } from '../constants';
import type { LandmarkerName, RequiredPartName } from '../types/frame';
import type { FaceResultLike, HandResultLike, NormalizedLandmarkLike, PoseResultLike } from './landmarkers';
import { toLandmarkFrame } from './convert';
import { requiredParts } from './confidence';
import { handResultOf, poseWithWrists } from '../../tests/fixtures/handTestSupport';
import { realLabel } from '../../tests/arbitraries';

// MediaPipe-shaped fixtures (field names as in @mediapipe/tasks-vision 1.2.3 results).
const lm = (x: number, y = 0.5, z = 0, visibility?: number): NormalizedLandmarkLike => (visibility === undefined ? { x, y, z } : { x, y, z, visibility });
function poseResult(left: number | undefined, right: number | undefined): PoseResultLike {
  const pts = Array.from({ length: 33 }, (_, i) => lm(i / 100, 0.5, 0, 0.9));
  pts[11] = lm(0.6, 0.4, 0, left);
  pts[12] = lm(0.4, 0.4, 0, right);
  return { landmarks: [pts] };
}
const handPts = (x: number): NormalizedLandmarkLike[] => Array.from({ length: 21 }, (_, i) => lm(x + i / 1000));
const handResult = (...hs: { label: string; score: number; x: number }[]): HandResultLike => ({
  landmarks: hs.map((h) => handPts(h.x)),
  handedness: hs.map((h) => [{ categoryName: h.label, score: h.score }]),
});
const faceResult = (): FaceResultLike => ({ faceLandmarks: [Array.from({ length: 478 }, (_, i) => lm(i / 1000))] });

const ALL: LandmarkerName[] = ['pose', 'hands', 'face'];
const base = { t: 1234.5, aspect: 4 / 3, declared: ALL, required: requiredParts(ALL, undefined, 'body') };

describe('toLandmarkFrame', () => {
  it('carries the timestamp and aspect, and converts pose, hands and face', () => {
    const f = toLandmarkFrame({ ...base, pose: poseResult(0.9, 0.8), hands: handResult({ label: realLabel('right'), score: 0.95, x: 0.2 }, { label: realLabel('left'), score: 0.9, x: 0.7 }), face: faceResult() });
    expect(f.t).toBe(1234.5);
    expect(f.aspect).toBeCloseTo(4 / 3);
    expect(f.pose).toHaveLength(33);
    expect(f.face).toHaveLength(478);
    expect(f.hands?.left).toHaveLength(21);
    expect(f.hands?.right).toHaveLength(21);
    expect(f.lowConfidence).toBe(false);
  });

  // camera-mirror-fix 3.3: the label is no longer swapped (HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT is false), so the label names the learner's own hand.
  it('labels hands anatomically: the label of a real right hand is the learner\'s right hand (un-mirrored video)', () => {
    const f = toLandmarkFrame({ ...base, hands: handResult({ label: 'Right', score: 0.95, x: 0.2 }) });
    expect(f.hands?.left).toBeUndefined();
    expect(f.hands?.right?.[0]).toMatchObject({ x: 0.2, visibility: 0.95 });
    const g = toLandmarkFrame({ ...base, hands: handResult({ label: 'Left', score: 0.95, x: 0.7 }) });
    expect(g.hands?.left?.[0]?.x).toBe(0.7);
    expect(g.hands?.right).toBeUndefined();
  });

  // Rewritten by hand-overlap-tracking task 4: a duplicate label no longer drops both hands (skeleton-core decision 5 is superseded).
  it('keeps both hands of a duplicate label and flags them; a lone low-score hand is omitted; an unknown label is skipped', () => {
    const dup = toLandmarkFrame({ ...base, hands: handResult({ label: 'Right', score: 0.99, x: 0.2 }, { label: 'Right', score: 0.99, x: 0.6 }) });
    expect(dup.hands?.left?.[0]?.x).toBe(0.6); // no pose: the larger x is the anatomical left hand
    expect(dup.hands?.right?.[0]?.x).toBe(0.2);
    expect(dup.handFlags).toEqual({ left: 'duplicate-label', right: 'duplicate-label' });
    expect(dup.parts.leftHand.detected && dup.parts.rightHand.detected).toBe(true);
    const lone = toLandmarkFrame({ ...base, hands: handResult({ label: 'Left', score: HAND_LABEL_MIN_SCORE - 0.01, x: 0.2 }) });
    expect(lone.hands).toBeUndefined();
    // With two hands, position places both whatever their scores are.
    const weak = toLandmarkFrame({ ...base, hands: handResult({ label: 'Left', score: HAND_LABEL_MIN_SCORE - 0.01, x: 0.2 }, { label: 'Right', score: 0.9, x: 0.7 }) });
    expect(weak.hands?.left?.[0]?.x).toBe(0.7);
    expect(weak.hands?.right?.[0]?.x).toBe(0.2);
    expect(weak.handFlags).toBeUndefined();
    expect(toLandmarkFrame({ ...base, hands: handResult({ label: 'Unknown', score: 0.99, x: 0.2 }) }).hands).toBeUndefined();
  });

  it('a missing face leaves the head undetected, and confidence 0 when the face is required', () => {
    const f = toLandmarkFrame({ ...base, pose: poseResult(0.9, 0.9) });
    expect(f.face).toBeUndefined();
    expect(f.parts.head).toEqual({ detected: false, confidence: 0 });
    expect(f.confidence).toBe(0);
    expect(f.lowConfidence).toBe(true);
    const noFaceNeeded = toLandmarkFrame({ ...base, declared: ['pose'], required: requiredParts(['pose'], undefined, 'body'), pose: poseResult(0.9, 0.8), face: faceResult() });
    expect(noFaceNeeded.face).toBeUndefined(); // undeclared results are not read
    expect(noFaceNeeded.confidence).toBeCloseTo(0.8);
  });

  it('clamps visibility to 0..1 and treats a missing visibility as 0', () => {
    const f = toLandmarkFrame({ ...base, declared: ['pose'], required: ['leftShoulder', 'rightShoulder'], pose: poseResult(1.7, -0.3) });
    expect(f.pose?.[11]?.visibility).toBe(1);
    expect(f.pose?.[12]?.visibility).toBe(0);
    expect(f.parts.leftShoulder).toEqual({ detected: true, confidence: 1 });
    const missing = toLandmarkFrame({ ...base, declared: ['pose'], required: ['leftShoulder', 'rightShoulder'], pose: poseResult(undefined, 0.9) });
    expect(missing.pose?.[11]?.visibility).toBe(0);
    expect(missing.confidence).toBe(0);
  });

  it('the face counts as 1.0 per landmark; hand landmarks carry the handedness score; clamped', () => {
    const f = toLandmarkFrame({ ...base, face: faceResult(), hands: handResult({ label: 'Left', score: 1.4, x: 0.5 }) });
    expect(f.face?.every((p) => p.visibility === 1)).toBe(true);
    expect(f.hands?.left?.every((p) => p.visibility === 1)).toBe(true);
  });

  it('frame confidence is the minimum over the required parts only', () => {
    const required: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'leftHand'];
    const f = toLandmarkFrame({ ...base, required, pose: poseResult(0.9, 0.7), hands: handResult({ label: 'Left', score: 0.8, x: 0.5 }), face: undefined });
    expect(f.confidence).toBeCloseTo(0.7);
    expect(f.parts.rightHand).toEqual({ detected: false, confidence: 0 }); // not required, so it does not drag confidence to 0
  });

  it('low confidence is strictly below the threshold', () => {
    const at = toLandmarkFrame({ ...base, declared: ['pose'], required: ['leftShoulder', 'rightShoulder'], pose: poseResult(CONFIDENCE_THRESHOLD, 0.9) });
    expect(at.lowConfidence).toBe(false);
    const below = toLandmarkFrame({ ...base, declared: ['pose'], required: ['leftShoulder', 'rightShoulder'], pose: poseResult(CONFIDENCE_THRESHOLD - 0.01, 0.9) });
    expect(below.lowConfidence).toBe(true);
  });

  it('empty results give a frame with nothing detected and confidence 0', () => {
    const f = toLandmarkFrame({ ...base, pose: { landmarks: [] }, hands: { landmarks: [], handedness: [] }, face: { faceLandmarks: [] } });
    expect(f.pose).toBeUndefined();
    expect(f.hands).toBeUndefined();
    expect(f.face).toBeUndefined();
    expect(f.confidence).toBe(0);
  });
});

// ---- hand-overlap-tracking, task 1: bug-condition tests, now passing since the fix of task 4 ----
// Each documents the defect named in .kiro/specs/hand-overlap-tracking/bugfix.md.
describe('hand-overlap-tracking: duplicate handedness labels (bug condition)', () => {
  const HANDS_ONLY: LandmarkerName[] = ['pose', 'hands'];
  const handsBase = { t: 500, aspect: 4 / 3, declared: HANDS_ONLY, required: requiredParts(HANDS_ONLY, undefined, 'body') };

  // Defect 1.1 and 1.5: `labelHands` used to drop both hands when the labels are equal, even with the pose wrists next to them.
  it('1.1: two hands labelled "Left" with pose wrists on them keep both hands, each next to its own pose wrist', () => {
    // Anatomical left (pose index 15) is on the image's right in the un-mirrored video.
    const pose = poseWithWrists({ left: { x: 0.56, y: 0.5 }, right: { x: 0.44, y: 0.5 } });
    const hands = handResultOf({ label: 'Left', score: 0.99, x: 0.56 }, { label: 'Left', score: 0.99, x: 0.44 });
    const f = toLandmarkFrame({ ...handsBase, pose, hands });
    expect(f.hands?.left?.[0]?.x).toBeCloseTo(0.56, 6);
    expect(f.hands?.right?.[0]?.x).toBeCloseTo(0.44, 6);
    expect(f.parts.leftHand.detected).toBe(true);
    expect(f.parts.rightHand.detected).toBe(true);
  });

  // Defect 1.1: same case with no pose. The hand with the larger x is the anatomical left hand (un-mirrored image).
  it('1.2: two hands both labelled "Right" and no pose are placed by position: larger x is left', () => {
    const hands = handResultOf({ label: 'Right', score: 0.99, x: 0.3 }, { label: 'Right', score: 0.99, x: 0.6 });
    const f = toLandmarkFrame({ ...base, declared: ['hands'], required: requiredParts(['hands'], undefined, 'hand'), hands });
    expect(f.hands?.left?.[0]?.x).toBeCloseTo(0.6, 6);
    expect(f.hands?.right?.[0]?.x).toBeCloseTo(0.3, 6);
  });
});

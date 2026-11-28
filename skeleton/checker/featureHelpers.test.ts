import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bodyFrame, handFrame, withHandFlags, withPoseVisibility } from '../../tests/fixtures/handTestSupport';
import { CONFIDENCE_THRESHOLD, MIN_FEATURE_VISIBLE_FRAMES, POSE_CONTACT_DISTANCE, UNCERTAIN_MARGIN } from '../constants';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { contactFromPose, featureKind, gradeability, isFeatureVisible, judgeFeatures, visibleFrames, type FeatureSpec, type FeatureVerdict } from './features';
import type { PartSpec } from './landmarks';

// hand-overlap-tracking, task 5.1: unit tests of the feature helpers (the properties P-H7 to P-H9 are in features.test.ts).
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const hand21 = (x = 0): Point3[] => range(21).map((i) => ({ x: x + i / 10, y: 0, z: 0 }));
const pose33 = (): Point3[] => range(33).map((i) => ({ x: i / 10, y: 0, z: 0 }));
const vis = (v: number, overrides: Record<number, number> = {}): number[] => range(33).map((i) => overrides[i] ?? v);

const RIGHT: FeatureSpec = { name: 'handshape-right', bodyPart: 'right hand', parts: [{ name: 'right hand', source: 'rightHand', indices: range(21) }] };
const LEFT: FeatureSpec = { name: 'handshape-left', bodyPart: 'left hand', parts: [{ name: 'left hand', source: 'leftHand', indices: range(21) }] };
const ARMS: FeatureSpec = { name: 'location', bodyPart: 'arms', parts: [{ name: 'arms', source: 'pose', indices: [13, 14, 15, 16] }] };
const FACE: FeatureSpec = { name: 'face', bodyPart: 'face', parts: [{ name: 'face', source: 'face', indices: [0] }] };
const MIXED: FeatureSpec = { name: 'touch', bodyPart: 'right hand and face', parts: [RIGHT.parts[0] as PartSpec, { name: 'wrist', source: 'pose', indices: [16] }] };
const match: FeatureVerdict = { status: 'match' };
const mismatch = (code: string): FeatureVerdict => ({ status: 'mismatch', mistake: { code, bodyPart: 'x', expected: 'e', actual: 'a', hint: 'h' } });

const body = (t: number, opts: { right?: boolean; left?: boolean; flag?: 'held' | 'overlap' | 'duplicate-label'; visibility?: number[]; face?: boolean } = {}): NormalisedFrame => {
  const hands = { ...(opts.left ? { left: hand21() } : {}), ...(opts.right ? { right: hand21() } : {}) };
  const f = bodyFrame(t, pose33(), opts.left || opts.right ? hands : undefined);
  const withFace = opts.face && f.mode === 'body' ? { ...f, face: [{ x: 0, y: 0, z: 0 }] } : f;
  return withHandFlags(withPoseVisibility(withFace, opts.visibility ?? vis(0.9)), opts.flag ? { right: opts.flag, left: opts.flag } : undefined);
};

describe('featureKind', () => {
  it('is pose, hand, face or mixed from the part sources', () => {
    expect(featureKind(ARMS)).toBe('pose');
    expect(featureKind(RIGHT)).toBe('hand');
    expect(featureKind({ ...RIGHT, parts: [RIGHT.parts[0] as PartSpec, LEFT.parts[0] as PartSpec] })).toBe('hand');
    expect(featureKind(FACE)).toBe('face');
    expect(featureKind(MIXED)).toBe('mixed');
    expect(featureKind({ name: 'n', bodyPart: 'b', parts: [] })).toBe('mixed');
  });
});

describe('isFeatureVisible', () => {
  it('a hand feature needs the hand present and unflagged, for each flag', () => {
    expect(isFeatureVisible(body(0, { right: true }), RIGHT)).toBe(true);
    expect(isFeatureVisible(body(0), RIGHT)).toBe(false);
    for (const flag of ['held', 'overlap', 'duplicate-label'] as const) expect(isFeatureVisible(body(0, { right: true, flag }), RIGHT), flag).toBe(false);
    expect(isFeatureVisible(handFrame(0, { right: hand21() }), RIGHT)).toBe(true);
  });

  it('a flag on one side does not hide the other side', () => {
    const f = withHandFlags(handFrame(0, { left: hand21(), right: hand21() }), { left: 'overlap' });
    expect(isFeatureVisible(f, LEFT)).toBe(false);
    expect(isFeatureVisible(f, RIGHT)).toBe(true);
  });

  it('a pose feature ignores hand flags and needs each used landmark at or above CONFIDENCE_THRESHOLD', () => {
    expect(isFeatureVisible(body(0, { right: true, left: true, flag: 'overlap' }), ARMS)).toBe(true);
    expect(isFeatureVisible(body(0, { visibility: vis(CONFIDENCE_THRESHOLD) }), ARMS)).toBe(true); // equal is visible
    expect(isFeatureVisible(body(0, { visibility: vis(0.9, { 15: CONFIDENCE_THRESHOLD - 0.01 }) }), ARMS)).toBe(false);
    expect(isFeatureVisible(body(0, { visibility: vis(0.1, { 13: 0.9, 14: 0.9, 15: 0.9 }) }), ARMS)).toBe(false); // 16 is not
    expect(isFeatureVisible(body(0, { visibility: vis(0.1, { 13: 0.9, 14: 0.9, 15: 0.9, 16: 0.9 }) }), ARMS)).toBe(true); // only used landmarks count
  });

  it('a pose feature is not visible in a hand-mode frame, and a body frame from before poseVisibility existed counts as visible', () => {
    expect(isFeatureVisible(handFrame(0, { right: hand21() }), ARMS)).toBe(false);
    expect(isFeatureVisible(bodyFrame(0, pose33()), ARMS)).toBe(true);
  });

  it('a face feature needs the face; a mixed feature needs every part', () => {
    expect(isFeatureVisible(body(0, { face: true }), FACE)).toBe(true);
    expect(isFeatureVisible(body(0), FACE)).toBe(false);
    expect(isFeatureVisible(body(0, { right: true }), MIXED)).toBe(true);
    expect(isFeatureVisible(body(0, { right: true, visibility: vis(0.9, { 16: 0.1 }) }), MIXED)).toBe(false);
    expect(isFeatureVisible(body(0, { right: true, flag: 'held' }), MIXED)).toBe(false);
  });

  it('a feature with no parts is never visible', () => {
    expect(isFeatureVisible(body(0, { right: true }), { name: 'n', bodyPart: 'b', parts: [] })).toBe(false);
  });

  it('visibleFrames keeps the visible frames in order', () => {
    const frames = [body(0, { right: true }), body(1, { right: true, flag: 'held' }), body(2), body(3, { right: true })];
    expect(visibleFrames(frames, RIGHT).map((f) => f.t)).toEqual([0, 3]);
  });
});

describe('judgeFeatures', () => {
  const frames = (n: number, opts: Parameters<typeof body>[1] = { right: true, left: true }) => range(n).map((i) => body(i * 50, opts));

  it('with exactly MIN_FEATURE_VISIBLE_FRAMES visible frames the feature is judged, with one fewer it is unseen', () => {
    expect(judgeFeatures(frames(MIN_FEATURE_VISIBLE_FRAMES), [RIGHT], () => match)).toEqual({ status: 'correct' });
    expect(judgeFeatures(frames(MIN_FEATURE_VISIBLE_FRAMES - 1), [RIGHT], () => match)).toEqual({ status: 'uncertain', unseen: [{ feature: 'handshape-right', bodyPart: 'right hand' }] });
  });

  it('the first mismatch in feature order is the mistake; uncertain beats correct; all match is correct', () => {
    const f = frames(5);
    expect(judgeFeatures(f, [RIGHT, LEFT], (_v, feature) => (feature === RIGHT ? mismatch('r') : mismatch('l')))).toMatchObject({ status: 'mistake', mistake: { code: 'r' } });
    expect(judgeFeatures(f, [RIGHT, LEFT], (_v, feature) => (feature === LEFT ? mismatch('l') : { status: 'uncertain' }))).toMatchObject({ status: 'mistake', mistake: { code: 'l' } });
    expect(judgeFeatures(f, [RIGHT, LEFT], (_v, feature) => (feature === LEFT ? match : { status: 'uncertain' }))).toEqual({ status: 'uncertain' });
    expect(judgeFeatures(f, [RIGHT, LEFT], () => match)).toEqual({ status: 'correct' });
  });

  it('an unseen feature blocks a mistake in another feature, and the judge is not called', () => {
    let calls = 0;
    const f = frames(5, { right: true }); // no left hand
    const result = judgeFeatures(f, [RIGHT, LEFT], () => (calls++, mismatch('r')));
    expect(result).toEqual({ status: 'uncertain', unseen: [{ feature: 'handshape-left', bodyPart: 'left hand' }] });
    expect(calls).toBe(0);
  });

  it('gives each feature only its own visible frames', () => {
    const f = [body(0, { right: true, left: true }), body(50, { right: true, left: true, flag: 'overlap' }), body(100, { right: true, left: true }), body(150, { right: true, left: true }), body(200, { right: true, left: true })];
    const seen = new Map<string, number[]>();
    judgeFeatures(f, [RIGHT, ARMS], (visible, feature) => (seen.set(feature.name, visible.map((x) => x.t)), match));
    expect(seen.get('handshape-right')).toEqual([0, 100, 150, 200]);
    expect(seen.get('location')).toEqual([0, 50, 100, 150, 200]); // pose features keep the overlapping frame
  });

  it('with no features nothing was judged: uncertain, never correct', () => {
    expect(judgeFeatures(frames(5), [], () => match)).toEqual({ status: 'uncertain' });
  });
});

describe('contactFromPose', () => {
  const left: PartSpec = { name: 'left wrist', source: 'pose', indices: [15] };
  const right: PartSpec = { name: 'right wrist', source: 'pose', indices: [16] };
  const at = (d: number, visibility = vis(0.9)): NormalisedFrame => {
    const pose = pose33();
    pose[15] = { x: 0, y: 0, z: 0 };
    pose[16] = { x: d, y: 0, z: 0 };
    return withPoseVisibility(bodyFrame(0, pose), visibility);
  };

  it('is contact up to the distance, unknown up to the distance plus UNCERTAIN_MARGIN, apart beyond', () => {
    expect(contactFromPose(at(0), { a: left, b: right })).toBe('contact');
    expect(contactFromPose(at(POSE_CONTACT_DISTANCE), { a: left, b: right })).toBe('contact');
    expect(contactFromPose(at(POSE_CONTACT_DISTANCE + 1e-6), { a: left, b: right })).toBe('unknown');
    expect(contactFromPose(at(POSE_CONTACT_DISTANCE + UNCERTAIN_MARGIN), { a: left, b: right })).toBe('unknown');
    expect(contactFromPose(at(POSE_CONTACT_DISTANCE + UNCERTAIN_MARGIN + 1e-6), { a: left, b: right })).toBe('apart');
    expect(contactFromPose(at(0.5), { a: left, b: right }, 0.6)).toBe('contact'); // another maxDist
  });

  it('is unknown when a wrist is not visible, the frame has no pose, or a part is not a pose part', () => {
    expect(contactFromPose(at(0, vis(0.9, { 16: 0.1 })), { a: left, b: right })).toBe('unknown');
    expect(contactFromPose(handFrame(0, { right: hand21() }), { a: left, b: right })).toBe('unknown');
    expect(contactFromPose(at(0), { a: left, b: RIGHT.parts[0] as PartSpec })).toBe('unknown');
  });

  it('uses the centroid of a group of landmarks', () => {
    const pose = pose33();
    pose[13] = { x: 0, y: 0, z: 0 };
    pose[15] = { x: 0.2, y: 0, z: 0 };
    pose[14] = { x: 1, y: 0, z: 0 };
    pose[16] = { x: 1.2, y: 0, z: 0 };
    const f = withPoseVisibility(bodyFrame(0, pose), vis(0.9));
    // Centroids at 0.1 and 1.1: distance 1.0.
    expect(contactFromPose(f, { a: { name: 'l', source: 'pose', indices: [13, 15] }, b: { name: 'r', source: 'pose', indices: [14, 16] } })).toBe('apart');
  });

  it('is not affected by hand flags or hand landmarks (property)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom('held', 'overlap', 'duplicate-label') , (d, flag) => {
        const plain = at(d);
        const flagged = withHandFlags(plain, { left: flag, right: flag });
        expect(contactFromPose(flagged, { a: left, b: right })).toBe(contactFromPose(plain, { a: left, b: right }));
      }),
    );
  });
});

describe('gradeability', () => {
  const recording = (n: number, opts: Parameters<typeof body>[1]) => range(n).map((i) => body(i * 50, opts));

  it('is full when every feature was visible in the recording', () => {
    expect(gradeability(recording(5, { right: true }), [RIGHT, ARMS])).toEqual({ level: 'full', ungradable: [] });
  });

  it('is partial when some features were not visible, naming them', () => {
    expect(gradeability(recording(5, { right: true, flag: 'overlap' }), [RIGHT, ARMS])).toEqual({
      level: 'partial',
      ungradable: [{ feature: 'handshape-right', bodyPart: 'right hand' }],
    });
  });

  it('is demo-only when none were visible, and with no features', () => {
    expect(gradeability(recording(5, {}), [RIGHT, LEFT]).level).toBe('demo-only');
    expect(gradeability([], [ARMS]).level).toBe('demo-only');
    expect(gradeability(recording(5, { right: true }), []).level).toBe('demo-only');
  });

  it('needs MIN_FEATURE_VISIBLE_FRAMES clear frames in the recording', () => {
    const rec = [...recording(MIN_FEATURE_VISIBLE_FRAMES - 1, { right: true }), ...recording(5, { right: true, flag: 'held' })];
    expect(gradeability(rec, [RIGHT]).level).toBe('demo-only');
    expect(gradeability([...rec, body(999, { right: true })], [RIGHT]).level).toBe('full');
  });
});

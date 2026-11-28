import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NormalisedFrame, Point3 } from '../../../skeleton/index';
import { faceVerdict, meanFace } from '../face';
import { COMPONENTS, descriptorOf, DESCRIPTOR_LENGTH, halvesOf, handshapeVerdict, handSeen, meanDescriptor } from '../handshape';
import { bodyFrame, faceOf, handFrames, NOMINAL_HAND, P, point, TIP, withTipChanged } from './frames';

// The design's starting values, written here so a change to a constant shows up as a failing test that says which value moved.
const TOL = 0.3;
const MARGIN = 0.1;
const FACE_TOL = 0.04;
const FACE_MARGIN = 0.02;
const NAMES = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger', 'thumb and index finger'];
const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });
const sign = fc.constantFrom(1, -1);
const take = handFrames(NOMINAL_HAND, 6);
const dist = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('P17: the finger descriptor (Req 4.7)', () => {
  it('has six numbers, named from the thumb to the thumb-index gap, and works out the nominal hand by hand', () => {
    expect([...COMPONENTS]).toEqual(NAMES);
    expect(DESCRIPTOR_LENGTH).toBe(6);
    const d = descriptorOf(NOMINAL_HAND) as number[];
    // The hand has size 1 and the wrist is the origin, so each ratio is the tip's distance from the wrist.
    TIP.forEach((t, k) => expect(d[k]).toBeCloseTo(Math.hypot((NOMINAL_HAND[t] as Point3).x, (NOMINAL_HAND[t] as Point3).y), 12));
    expect(d[5]).toBeCloseTo(dist(NOMINAL_HAND[4] as Point3, NOMINAL_HAND[8] as Point3), 12);
  });

  it('P17: is unchanged by translation and uniform scale of the hand', () => {
    const hand = fc.array(point, { minLength: 21, maxLength: 21 });
    fc.assert(
      fc.property(hand, range(0.1, 10), point, (h, s, t) => {
        fc.pre(dist(h[0] as Point3, h[9] as Point3) > 0.05);
        const moved = h.map((p) => P(p.x * s + t.x, p.y * s + t.y, p.z * s + t.z));
        const a = descriptorOf(h) as number[];
        const b = descriptorOf(moved) as number[];
        a.forEach((v, k) => expect(b[k]).toBeCloseTo(v, 6));
      }),
    );
  });

  it('is null for a short list, a missing hand and a hand with no size', () => {
    expect(descriptorOf(undefined)).toBeNull();
    expect(descriptorOf(NOMINAL_HAND.slice(0, 20))).toBeNull();
    expect(descriptorOf(NOMINAL_HAND.map(() => P(1, 1, 1)))).toBeNull();
    expect(meanDescriptor([])).toBeNull();
    expect(meanDescriptor([[0, 0, 0, 0, 0, 0], [2, 2, 2, 2, 2, 2]])).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('P17: a finger moved by more than the tolerance plus the margin is a mismatch that names that finger and which way the take differs', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 4 }), range(TOL + MARGIN + 0.02, 1), sign, (k, size, dir) => {
        const delta = size * dir;
        const attempt = handFrames(withTipChanged(NOMINAL_HAND, TIP[k] as number, delta), 6);
        const got = handshapeVerdict(attempt, take);
        expect(got).toMatchObject({ status: 'mismatch', component: k, finger: NAMES[k] });
        // The attempt's finger is longer when delta is positive, so the take is the more curled one.
        expect(got.status === 'mismatch' && got.direction).toBe(delta > 0 ? 'curled' : 'open');
      }),
    );
  });

  it('P17: the thumb or the index finger moved that far names itself or the gap between them (their tips make the gap)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1 }), range(TOL + MARGIN + 0.02, 0.8), sign, (k, size, dir) => {
        const got = handshapeVerdict(handFrames(withTipChanged(NOMINAL_HAND, TIP[k] as number, size * dir), 6), take);
        expect(got.status).toBe('mismatch');
        expect([NAMES[k], NAMES[5]]).toContain(got.status === 'mismatch' ? got.finger : '');
      }),
    );
  });

  it('P17: small differences are a match, differences between the tolerance and the margin are uncertain', () => {
    fc.assert(
      fc.property(fc.array(range(-0.12, 0.12), { minLength: 5, maxLength: 5 }), (deltas) => {
        const hand = deltas.reduce((h, d, k) => withTipChanged(h, TIP[k] as number, d), NOMINAL_HAND as Point3[]);
        expect(handshapeVerdict(handFrames(hand, 6), take)).toEqual({ status: 'match' });
      }),
    );
    fc.assert(
      fc.property(range(TOL + 0.01, TOL + MARGIN - 0.01), sign, (size, dir) => {
        expect(handshapeVerdict(handFrames(withTipChanged(NOMINAL_HAND, 12, size * dir), 6), take)).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('P17: compares the start and the end separately, and says which half differed', () => {
    const changed = withTipChanged(NOMINAL_HAND, 12, 0.7);
    const late = [...handFrames(NOMINAL_HAND, 3), ...handFrames(changed, 3)];
    const early = [...handFrames(changed, 3), ...handFrames(NOMINAL_HAND, 3)];
    expect(handshapeVerdict(late, take)).toMatchObject({ status: 'mismatch', finger: 'middle finger', half: 2 });
    expect(handshapeVerdict(early, take)).toMatchObject({ status: 'mismatch', finger: 'middle finger', half: 1 });
    // A hand that changes shape in the take is matched by an attempt that changes the same way.
    expect(handshapeVerdict(late, late)).toEqual({ status: 'match' });
  });

  it('P17: frames in which the hand was not clearly visible never decide it, whatever their landmarks say', () => {
    const flags = fc.constantFrom('held', 'overlap', 'duplicate-label' as const);
    fc.assert(
      fc.property(fc.array(fc.tuple(flags, fc.array(point, { minLength: 21, maxLength: 21 })), { minLength: 1, maxLength: 6 }), fc.integer({ min: 2, max: 4 }), range(-1, 1), (junk, k, delta) => {
        const clear = handFrames(withTipChanged(NOMINAL_HAND, TIP[k] as number, delta), 6);
        const noisy: NormalisedFrame[] = [...clear, ...junk.map(([flag, hand], i) => bodyFrame({ t: 1000 + i, hands: { right: hand }, handFlags: { right: flag } }))];
        expect(handshapeVerdict(noisy, take)).toEqual(handshapeVerdict(clear, take));
        expect(handshapeVerdict(clear, [...take, ...junk.map(([flag, hand]) => bodyFrame({ hands: { right: hand }, handFlags: { right: flag } }))])).toEqual(handshapeVerdict(clear, take));
      }),
    );
  });

  it('is uncertain, never a mistake, when the hand was never clearly visible in the attempt or in the take, or fewer than two frames are usable', () => {
    const flagged = handFrames(NOMINAL_HAND, 6, { handFlags: { right: 'overlap' } });
    expect(handshapeVerdict(flagged, take)).toEqual({ status: 'uncertain' });
    expect(handshapeVerdict(take, flagged)).toEqual({ status: 'uncertain' });
    expect(handshapeVerdict(handFrames(NOMINAL_HAND, 1), take)).toEqual({ status: 'uncertain' });
    expect(handshapeVerdict([], take)).toEqual({ status: 'uncertain' });
    expect(halvesOf(handFrames(NOMINAL_HAND, 5), 'right')).not.toBeNull();
    expect(halvesOf(handFrames(NOMINAL_HAND, 5), 'left')).toBeNull();
  });

  it('judges the left hand with the same rules when asked for it', () => {
    const left = Array.from({ length: 6 }, () => bodyFrame({ hands: { left: NOMINAL_HAND } }));
    expect(handshapeVerdict(left, left, 'left')).toEqual({ status: 'match' });
    expect(handSeen(left[0] as NormalisedFrame, 'left')).toBe(true);
    expect(handSeen(left[0] as NormalisedFrame, 'right')).toBe(false);
    expect(handSeen(bodyFrame({ hands: { left: NOMINAL_HAND }, handFlags: { left: 'held' } }), 'left')).toBe(false);
  });
});

describe('face cue (Req 4.8)', () => {
  const frames = (shift: Point3, n = 5): NormalisedFrame[] => Array.from({ length: n }, () => bodyFrame({ face: faceOf(8, shift) }));
  const base = frames(P(0, 0, 0));

  it('is a match within the tolerance, uncertain up to the margin and a mismatch beyond it, by the mean distance of the chosen landmarks', () => {
    fc.assert(
      fc.property(range(0, FACE_TOL - 0.002), range(FACE_TOL + 0.002, FACE_TOL + FACE_MARGIN - 0.002), range(FACE_TOL + FACE_MARGIN + 0.002, 1), (a, b, c) => {
        expect(faceVerdict(frames(P(a, 0, 0)), base, [1, 3, 5])).toMatchObject({ status: 'match' });
        expect(faceVerdict(frames(P(0, b, 0)), base, [1, 3, 5])).toMatchObject({ status: 'uncertain' });
        expect(faceVerdict(frames(P(0, 0, c)), base, [1, 3, 5])).toMatchObject({ status: 'mismatch' });
      }),
    );
  });

  it('reports the distance, and only reads the landmarks it was told to', () => {
    const got = faceVerdict(frames(P(0.3, 0, 0)), base, [2]);
    expect(got.status === 'mismatch' && got.distance).toBeCloseTo(0.3, 12);
    // Moving a landmark that is not chosen changes nothing.
    const other = Array.from({ length: 5 }, () => bodyFrame({ face: faceOf(8).map((p, i) => (i === 7 ? P(9, 9, 9) : p)) }));
    expect(faceVerdict(other, base, [1, 2])).toMatchObject({ status: 'match', distance: 0 });
  });

  it('is uncertain, never a mistake, when the attempt or the take has no face, or a chosen landmark is missing', () => {
    const noFace = Array.from({ length: 5 }, () => bodyFrame());
    expect(faceVerdict(noFace, base, [1])).toEqual({ status: 'uncertain', distance: null });
    expect(faceVerdict(base, noFace, [1])).toEqual({ status: 'uncertain', distance: null });
    expect(faceVerdict(base, base, [50])).toEqual({ status: 'uncertain', distance: null });
    expect(faceVerdict(base, base, [])).toEqual({ status: 'uncertain', distance: null });
    expect(meanFace([{ mode: 'hand', t: 0, confidence: 1, hands: { right: [P(0, 0, 0)] } }], [0])).toBeNull();
  });

  it('averages over the frames that have the face and ignores the rest', () => {
    const mixed = [...frames(P(0.1, 0, 0), 3), bodyFrame(), bodyFrame()];
    const got = meanFace(mixed, [0]) as Point3[];
    expect(got[0]?.x).toBeCloseTo(0.1, 12);
  });
});

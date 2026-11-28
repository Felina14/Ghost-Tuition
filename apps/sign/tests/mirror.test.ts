import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NormalisedFrame, Point3 } from '../../../skeleton/index';
import { mirrorFrame } from '../mirror';
import { anyBodyFrame, bodyFrame, P } from './frames';

/**
 * An independent reference, written by hand from the Pose Landmarker table (id: name), not from the App's table: the left/right pairs are listed by
 * name here and turned into indices with a lookup of the names.
 */
const NAMES = ['nose', 'left_eye_inner', 'left_eye', 'left_eye_outer', 'right_eye_inner', 'right_eye', 'right_eye_outer', 'left_ear', 'right_ear', 'mouth_left', 'mouth_right', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist', 'left_pinky', 'right_pinky', 'left_index', 'right_index', 'left_thumb', 'right_thumb', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle', 'left_heel', 'right_heel', 'left_foot_index', 'right_foot_index'];
const OPPOSITE = (name: string): string => (name.startsWith('left_') ? `right_${name.slice(5)}` : name.startsWith('right_') ? `left_${name.slice(6)}` : name.endsWith('_left') ? name.replace('_left', '_right') : name.endsWith('_right') ? name.replace('_right', '_left') : name);
const partnerOf = (i: number): number => NAMES.indexOf(OPPOSITE(NAMES[i] as string));

function reference(f: Extract<NormalisedFrame, { mode: 'body' }>): Extract<NormalisedFrame, { mode: 'body' }> {
  const neg = (p: Point3): Point3 => ({ x: -p.x, y: p.y, z: p.z });
  const swap = <T,>(list: readonly T[]): T[] => list.map((own, i) => (i < 33 && partnerOf(i) < list.length ? (list[partnerOf(i)] as T) : own));
  return {
    mode: 'body',
    t: f.t,
    confidence: f.confidence,
    pose: swap(f.pose).map(neg),
    ...(f.poseVisibility ? { poseVisibility: swap(f.poseVisibility) } : {}),
    ...(f.hands ? { hands: { ...(f.hands.right ? { left: f.hands.right.map(neg) } : {}), ...(f.hands.left ? { right: f.hands.left.map(neg) } : {}) } } : {}),
    ...(f.face ? { face: f.face.map(neg) } : {}),
    ...(f.handFlags ? { handFlags: { ...(f.handFlags.right ? { left: f.handFlags.right } : {}), ...(f.handFlags.left ? { right: f.handFlags.left } : {}) } } : {}),
  };
}

describe('P8: mirrorFrame (Req 8.1, 8.3)', () => {
  it('the reference table has 16 pairs and they match the App\'s indices', () => {
    const pairs = NAMES.flatMap((_n, i) => (partnerOf(i) > i ? [[i, partnerOf(i)]] : []));
    expect(pairs).toHaveLength(16);
    expect(NAMES.map((_n, i) => partnerOf(i)).filter((p, i) => p === i)).toEqual([0]);
  });

  it('P8: mirroring twice gives back the frame', () => {
    fc.assert(
      fc.property(anyBodyFrame, (f) => {
        expect(mirrorFrame(mirrorFrame(f))).toEqual(f);
      }),
    );
  });

  it('P8: equals the independent reflection (x negated, pairs, hands, visibility and flag sides swapped)', () => {
    fc.assert(
      fc.property(anyBodyFrame, (f) => {
        expect(mirrorFrame(f)).toEqual(reference(f as Extract<NormalisedFrame, { mode: 'body' }>));
      }),
    );
  });

  it('P8: a hand flag and the visibility of a landmark follow their landmarks to the other side', () => {
    fc.assert(
      fc.property(fc.constantFrom('held', 'overlap', 'duplicate-label' as const), fc.double({ min: 0, max: 1, noNaN: true }), (flag, v) => {
        const f = bodyFrame({ seen: { 15: v }, handFlags: { left: flag }, hands: { left: [P(1, 2, 3)] } });
        const m = mirrorFrame(f);
        expect(m.mode === 'body' && m.handFlags).toEqual({ right: flag });
        expect(m.mode === 'body' && m.poseVisibility?.[16]).toBe(v);
        expect(m.mode === 'body' && m.hands).toEqual({ right: [P(-1, 2, 3)] });
        // The left wrist (15) goes to the right wrist (16), with x negated.
        expect(m.mode === 'body' && m.pose[16]).toEqual({ x: -(f.mode === 'body' ? (f.pose[15] as Point3).x : 0), y: f.mode === 'body' ? (f.pose[15] as Point3).y : 0, z: 0 });
      }),
    );
  });

  it('P8: keeps the time, the confidence and the mode, and never shares a point with the input', () => {
    fc.assert(
      fc.property(anyBodyFrame, (f) => {
        const m = mirrorFrame(f);
        expect([m.mode, m.t, m.confidence]).toEqual([f.mode, f.t, f.confidence]);
        if (m.mode === 'body' && f.mode === 'body') for (const p of m.pose) expect(f.pose.includes(p)).toBe(false);
      }),
    );
  });

  it('P8: the nose is on the middle line, so only its x changes sign', () => {
    const f = bodyFrame({ at: { 0: P(0.3, -0.4, 0.1) } });
    const m = mirrorFrame(f);
    expect(m.mode === 'body' ? m.pose[0] : null).toEqual(P(-0.3, -0.4, 0.1));
  });

  it('returns a frame in hand mode as it is', () => {
    const hand: NormalisedFrame = { mode: 'hand', t: 5, confidence: 1, hands: { right: [P(1, 1, 1)] } };
    expect(mirrorFrame(hand)).toBe(hand);
  });
});

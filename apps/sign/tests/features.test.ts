import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckResult, FeatureSpec, FeatureVerdict, NormalisedFrame, Recording } from '../../../skeleton/index';
import { featureKind, framesOfRecording, gradeability, isFeatureVisible, judgeFeatures } from '../../../skeleton/index';
import { FEATURE_ORDER, featureSpecs, movementParts, movementVerdict } from '../features';
import { HINTS } from '../hints';
import { locationParts } from '../location';
import type { HandUse, Orientation, SignFeatures } from '../types';
import { bodyFrame, faceOf, handFrames, IX, NOMINAL_HAND, P } from './frames';

const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });
const orientation = fc.constantFrom<Orientation>('right', 'left', 'both', 'none');
const features = fc.record({ location: fc.boolean(), face: fc.boolean() }).map((o): SignFeatures => ({ ...(o.location ? { location: { zone: 'chin' as const } } : {}), ...(o.face ? { face: { indices: [1, 2], say: 'eyebrows up' } } : {}) }));
const hands = fc.constantFrom<HandUse>('one', 'two');

describe('featureSpecs (Req 4.1, 4.2, 6.1 to 6.3)', () => {
  it('lists the features in the fixed priority order, with location and face only when a signer confirmed them', () => {
    expect([...FEATURE_ORDER]).toEqual(['hand', 'location', 'handshape', 'movement', 'face']);
    fc.assert(
      fc.property(hands, features, orientation, (h, f, o) => {
        const names = featureSpecs({ hands: h, features: f }, o).map((s) => s.name);
        expect(names).toEqual(FEATURE_ORDER.filter((n) => (n === 'location' ? !!f.location : n === 'face' ? !!f.face : true)));
      }),
    );
  });

  it('builds each feature on the right kind of landmark: pose for hand, location and movement, hand landmarks for handshape, the face for face', () => {
    const specs = featureSpecs({ hands: 'one', features: { location: { zone: 'chin' }, face: { indices: [1], say: 'x' } } });
    expect(specs.map((s) => [s.name, featureKind(s)])).toEqual([['hand', 'pose'], ['location', 'pose'], ['handshape', 'hand'], ['movement', 'pose'], ['face', 'face']]);
    expect(specs.map((s) => s.bodyPart)).toEqual(['hands', 'hand position', 'right hand', 'arm', 'face']);
  });

  it('uses the wrists of both sides for `hand`, the signing wrist, elbow and the anchors for `location`, all 21 landmarks for `handshape`', () => {
    const specs = featureSpecs({ hands: 'one', features: { location: { zone: 'chin' } } });
    const by = (n: string): FeatureSpec => specs.find((s) => s.name === n) as FeatureSpec;
    expect(by('hand').parts.map((p) => p.indices)).toEqual([[IX.wristR], [IX.wristL]]);
    expect(by('location').parts).toEqual(locationParts());
    expect(by('handshape').parts).toHaveLength(1);
    expect(by('handshape').parts[0]).toMatchObject({ source: 'rightHand', indices: Array.from({ length: 21 }, (_v, i) => i) });
    expect(by('movement').parts.map((p) => [p.source, p.indices[0]])).toEqual([['pose', IX.wristR], ['pose', IX.elbowR]]);
  });

  it('a two-handed sign judges both hands and both arms', () => {
    const specs = featureSpecs({ hands: 'two', features: {} });
    expect(specs.find((s) => s.name === 'handshape')?.parts.map((p) => p.source)).toEqual(['rightHand', 'leftHand']);
    expect(specs.find((s) => s.name === 'handshape')?.bodyPart).toBe('hands');
    expect(movementParts('two').map((p) => p.indices[0])).toEqual([IX.wristR, IX.elbowR, IX.wristL, IX.elbowL]);
  });

  it('only a `left` orientation writes the specs for the left side; the others use the recorded right side', () => {
    const left = featureSpecs({ hands: 'one', features: { location: { zone: 'chin' } } }, 'left');
    expect(left.find((s) => s.name === 'handshape')?.parts[0]).toMatchObject({ source: 'leftHand', name: 'left hand' });
    expect(left.find((s) => s.name === 'movement')?.parts.map((p) => p.indices[0])).toEqual([IX.wristL, IX.elbowL]);
    expect(left.find((s) => s.name === 'location')?.parts.slice(0, 2).map((p) => p.indices[0])).toEqual([IX.wristL, IX.elbowL]);
    for (const o of ['right', 'both', 'none'] as const) expect(featureSpecs({ hands: 'one', features: {} }, o)).toEqual(featureSpecs({ hands: 'one', features: {} }, 'right'));
  });

  it('depends only on the sign and the orientation, never on frames or takes', () => {
    fc.assert(
      fc.property(hands, features, orientation, (h, f, o) => {
        expect(featureSpecs({ hands: h, features: f }, o)).toEqual(featureSpecs({ hands: h, features: { ...f } }, o));
      }),
    );
  });

  it('a feature is seen in a frame only when all its landmarks were: pose features ignore hand flags, the handshape needs an unflagged hand', () => {
    const specs = featureSpecs({ hands: 'one', features: { location: { zone: 'chin' } } });
    const flagged = bodyFrame({ hands: { right: NOMINAL_HAND }, handFlags: { right: 'overlap' } });
    const clear = bodyFrame({ hands: { right: NOMINAL_HAND } });
    expect(specs.map((s) => isFeatureVisible(flagged, s))).toEqual([true, true, false, true]);
    expect(specs.map((s) => isFeatureVisible(clear, s))).toEqual([true, true, true, true]);
  });

  it('`gradeability` tells an author that a take made with the hand hidden cannot be graded on its handshape', () => {
    const rec = (frames: NormalisedFrame[]): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: frames.map((f) => ({ t: f.t, ...(f.mode === 'body' ? { pose: f.pose, ...(f.hands ? { hands: f.hands } : {}), ...(f.handFlags ? { handFlags: f.handFlags } : {}) } : {}) })) });
    const specs = featureSpecs({ hands: 'one', features: {} });
    const good = gradeability(framesOfRecording(rec(handFrames(NOMINAL_HAND, 6))), specs);
    expect(good.level).toBe('full');
    const hidden = gradeability(framesOfRecording(rec(handFrames(NOMINAL_HAND, 6, { handFlags: { right: 'overlap' } }))), specs);
    expect(hidden.level).toBe('partial');
    expect(hidden.ungradable.map((u) => u.feature)).toEqual(['handshape']);
  });
});

describe('P15: with several features wrong the first in the priority order is the mistake (Req 4.2)', () => {
  const sign = { hands: 'one' as const, features: { location: { zone: 'chin' as const }, face: { indices: [1, 2], say: 'eyebrows up' } } };
  const frames = Array.from({ length: 5 }, (_v, i) => bodyFrame({ t: i * 50, hands: { right: NOMINAL_HAND }, face: faceOf(4) }));
  const specs = featureSpecs(sign);
  const mistakes: Record<string, () => ReturnType<(typeof HINTS)['sign.hand']>> = {
    hand: () => HINTS['sign.hand']({ expected: 'one', actual: 'two' }),
    location: () => HINTS['sign.location']({ kind: 'zone', expected: 'chin', actual: 'chest' }),
    handshape: () => HINTS['sign.handshape']({ finger: 'index finger', direction: 'open' }),
    movement: () => HINTS['sign.movement']({ part: 'right hand' }),
    face: () => HINTS['sign.face']({ say: 'eyebrows up' }),
  };

  it('P15: returns exactly one Mistake_Event, the first wrong feature in the order hand, location, handshape, movement, face', () => {
    fc.assert(
      fc.property(fc.subarray([...FEATURE_ORDER]), (wrong) => {
        const seen: string[] = [];
        const result: CheckResult = judgeFeatures(frames, specs, (visible, spec): FeatureVerdict => {
          seen.push(spec.name);
          expect(visible.length).toBe(frames.length);
          return wrong.includes(spec.name as (typeof FEATURE_ORDER)[number]) ? { status: 'mismatch', mistake: (mistakes[spec.name] as () => ReturnType<typeof mistakes[string]>)() } : { status: 'match' };
        });
        const first = FEATURE_ORDER.find((n) => wrong.includes(n));
        if (!first) expect(result).toEqual({ status: 'correct' });
        else {
          expect(result.status).toBe('mistake');
          expect(result.status === 'mistake' && result.mistake.code).toBe(`sign.${first}`);
          // Nothing after the first mismatch is judged, so there is one mistake and no more.
          expect(seen[seen.length - 1]).toBe(first);
        }
      }),
    );
  });
});

describe('P16: the movement verdict follows the Skeleton\'s DTW thresholds (Req 4.6)', () => {
  const MATCH = 0.2;
  const MARGIN = 0.1;
  const still = (n: number): NormalisedFrame[] => Array.from({ length: n }, (_v, i) => bodyFrame({ t: i * 50 }));
  /** The same still pose with the right wrist and elbow moved down by `dy` and `dyElbow`: every pair of frames is then the same distance apart, so the DTW distance is that mean. */
  const shifted = (n: number, dy: number, dyElbow = dy, left = 0): NormalisedFrame[] =>
    Array.from({ length: n }, (_v, i) => bodyFrame({ t: i * 50, at: { [IX.wristR]: P(-0.8, 1.55 + dy), [IX.elbowR]: P(-0.7, 0.75 + dyElbow), [IX.wristL]: P(0.8, 1.55 + left) } }));

  it('P16: a match at or below the threshold, a mismatch above it plus the margin, uncertain in between', () => {
    fc.assert(
      fc.property(range(0, MATCH - 0.005), range(MATCH + 0.005, MATCH + MARGIN - 0.005), range(MATCH + MARGIN + 0.005, 2), (a, b, c) => {
        const take = still(10);
        expect(movementVerdict(shifted(10, a), take, 'one').status).toBe('match');
        expect(movementVerdict(shifted(10, b), take, 'one').status).toBe('uncertain');
        expect(movementVerdict(shifted(10, c), take, 'one')).toMatchObject({ status: 'mismatch' });
        expect((movementVerdict(shifted(10, c), take, 'one') as { distance: number }).distance).toBeCloseTo(c, 9);
      }),
    );
  });

  it('P16: the mismatch names the part that moved most (the hand or the elbow)', () => {
    fc.assert(
      fc.property(range(0.8, 2), (big) => {
        const take = still(10);
        expect(movementVerdict(shifted(10, big, 0), take, 'one')).toMatchObject({ status: 'mismatch', part: 'right hand' });
        expect(movementVerdict(shifted(10, 0, big), take, 'one')).toMatchObject({ status: 'mismatch', part: 'right elbow' });
        expect(movementVerdict(shifted(10, 0, 0, big * 2), take, 'two')).toMatchObject({ status: 'mismatch', part: 'left hand' });
      }),
    );
  });

  it('P16: a left hand that moved does not matter to a one-handed sign, which looks at the signing side only', () => {
    expect(movementVerdict(shifted(10, 0, 0, 3), still(10), 'one')).toMatchObject({ status: 'match' });
  });

  it('P16: a different speed, a window that is too short and a part that was not seen are uncertain, never a mistake', () => {
    expect(movementVerdict(shifted(25, 0), still(10), 'one')).toEqual({ status: 'uncertain', distance: null });
    expect(movementVerdict(shifted(4, 0), still(10), 'one')).toEqual({ status: 'uncertain', distance: null });
    expect(movementVerdict([], still(10), 'one')).toEqual({ status: 'uncertain', distance: null });
    const hidden = Array.from({ length: 10 }, (_v, i) => bodyFrame({ t: i * 50, seen: { [IX.elbowR]: 0 } }));
    expect(movementVerdict(hidden, still(10), 'one').status).toBe('uncertain');
  });

  it('does not read the hands: hand flags and hand landmarks never change a movement verdict (Req 6.2)', () => {
    fc.assert(
      fc.property(range(0, 1), (dy) => {
        const noisy = shifted(10, dy).map((f) => ({ ...f, handFlags: { left: 'overlap', right: 'held' }, hands: { left: [P(5, 5, 5)], right: [P(-5, -5, -5)] } }) as NormalisedFrame);
        expect(movementVerdict(noisy, still(10), 'one')).toEqual(movementVerdict(shifted(10, dy), still(10), 'one'));
      }),
    );
  });

  it('uses the left side for a left orientation that has not been mirrored', () => {
    const takeL = still(10);
    const moved = Array.from({ length: 10 }, (_v, i) => bodyFrame({ t: i * 50, at: { [IX.wristL]: P(0.8, 3) } }));
    expect(movementVerdict(moved, takeL, 'one', 'left')).toMatchObject({ status: 'mismatch', part: 'left hand' });
    expect(movementVerdict(moved, takeL, 'one', 'right').status).toBe('match');
  });
});

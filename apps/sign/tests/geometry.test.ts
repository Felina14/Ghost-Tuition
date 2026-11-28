import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HandFlag, NormalisedFrame, Point3 } from '../../../skeleton/index';
import { POSE_CONTACT_DISTANCE } from '../../../skeleton/index';
import { anchorsOf, contactVerdict, distancesTo, hasLocation, locationParts, locationVerdict, zoneOf } from '../location';
import { mirrorFrame } from '../mirror';
import { orientationOf } from '../orientation';
import type { HandUse, Orientation, Zone } from '../types';
import { bodyFrame, IX, LOWERED_L, LOWERED_R, P, point, RAISED_L, RAISED_R, REST_ANCHORS, withRight } from './frames';

// Reference values written out here, not imported from the App: the zone radius, the margin, the dwell fraction, the play fraction and the contact distance
// are the design's starting values. If a constant is tuned, these change with it on purpose (and the test says which one).
const TOL = 0.2;
const MARGIN = 0.1;
const MIN_FRACTION = 0.3;
const PLAY_FRACTION = 0.3;
const MIN_SEEN = 3;
const A = REST_ANCHORS;
const dist = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// Orientation
// ---------------------------------------------------------------------------------------------------------------------------------------------------

type Pos = 'raised' | 'lowered' | 'unseen';
interface Step {
  readonly r: Pos;
  readonly l: Pos;
  readonly hips: boolean;
}
const step: fc.Arbitrary<Step> = fc.record({ r: fc.constantFrom<Pos>('raised', 'lowered', 'unseen'), l: fc.constantFrom<Pos>('raised', 'lowered', 'unseen'), hips: fc.boolean() });

function frameOfStep(s: Step, extra: { flags?: boolean } = {}): NormalisedFrame {
  const flag: HandFlag = 'overlap';
  return bodyFrame({
    at: { [IX.wristR]: s.r === 'raised' ? RAISED_R : LOWERED_R, [IX.wristL]: s.l === 'raised' ? RAISED_L : LOWERED_L },
    seen: { [IX.wristR]: s.r === 'unseen' ? 0 : 1, [IX.wristL]: s.l === 'unseen' ? 0 : 1, [IX.hipL]: s.hips ? 1 : 0 },
    ...(extra.flags ? { handFlags: { left: flag, right: flag }, hands: { left: [P(9, 9, 9)], right: [P(-9, -9, -9)] } } : {}),
  });
}

/** An independent reading of the rules, in terms of the steps rather than frames. */
function reference(steps: readonly Step[]) {
  const side = (pos: 'r' | 'l') => {
    const measured = steps.filter((s) => s[pos] !== 'unseen' && s.hips).length;
    const raised = steps.filter((s) => s[pos] === 'raised' && s.hips).length;
    const seen = measured >= MIN_SEEN;
    return { seen, used: seen && raised / measured >= PLAY_FRACTION };
  };
  const r = side('r');
  const l = side('l');
  const orientation: Orientation = r.used && l.used ? 'both' : r.used ? 'right' : l.used ? 'left' : 'none';
  return { r, l, orientation };
}

/** The decision table of the design, for a sign that needs `hands` hands. */
function expectedKind(hands: HandUse, ref: ReturnType<typeof reference>): { kind: string; mirrored?: boolean; unseen?: string[] } {
  const unseen = [...(ref.r.seen ? [] : ['right hand']), ...(ref.l.seen ? [] : ['left hand'])];
  const o = ref.orientation;
  if (hands === 'one') {
    if (o === 'right') return { kind: 'judge', mirrored: false };
    if (o === 'left') return { kind: 'judge', mirrored: true };
    if (o === 'both') return { kind: 'hand-count' };
    return { kind: 'uncertain', unseen };
  }
  if (o === 'both') return { kind: 'judge', mirrored: false };
  if (unseen.length > 0) return { kind: 'uncertain', unseen };
  if (o === 'none') return { kind: 'uncertain', unseen: [] };
  return { kind: 'hand-count' };
}

describe('orientationOf (Req 4.4, 6.7, 8.1 to 8.3)', () => {
  it('names which hands were used, from the pose wrists, against an independent reading of the rules', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 14 }), fc.constantFrom<HandUse>('one', 'two'), (steps, hands) => {
        const got = orientationOf(steps.map((s) => frameOfStep(s)), hands);
        const ref = reference(steps);
        expect(got.orientation).toBe(ref.orientation);
        const want = expectedKind(hands, ref);
        expect(got.decision.kind).toBe(want.kind);
        if (got.decision.kind === 'judge') expect(got.decision.mirrored).toBe(want.mirrored);
        if (got.decision.kind === 'uncertain') expect((got.decision.unseen ?? []).map((u) => u.bodyPart)).toEqual(want.unseen);
        if (got.decision.kind === 'hand-count') expect(got.decision).toEqual({ kind: 'hand-count', expected: hands, actual: hands === 'one' ? 'two' : 'one' });
      }),
    );
  });

  it('is the same whatever the hand flags and hand landmarks say (pose only)', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 14 }), fc.constantFrom<HandUse>('one', 'two'), (steps, hands) => {
        const plain = orientationOf(steps.map((s) => frameOfStep(s)), hands);
        const flagged = orientationOf(steps.map((s) => frameOfStep(s, { flags: true })), hands);
        expect(flagged).toEqual(plain);
      }),
    );
  });

  it('a hand that was not seen is "not seen", not "not used": it is named, and it is never a mistake', () => {
    const frames = Array.from({ length: 6 }, () => frameOfStep({ r: 'raised', l: 'unseen', hips: true }));
    const two = orientationOf(frames, 'two');
    expect(two.orientation).toBe('right');
    expect(two.decision).toEqual({ kind: 'uncertain', unseen: [{ feature: 'hand', bodyPart: 'left hand' }] });
    // One frame short of MIN_FEATURE_VISIBLE_FRAMES is still "not seen".
    const few = [...frames.slice(0, 2), ...Array.from({ length: 4 }, () => frameOfStep({ r: 'unseen', l: 'unseen', hips: true }))];
    expect(orientationOf(few, 'one').decision).toEqual({ kind: 'uncertain', unseen: [{ feature: 'hand', bodyPart: 'right hand' }, { feature: 'hand', bodyPart: 'left hand' }] });
  });

  it('with no frames, one hand needed and two hands needed are both uncertain, naming both hands', () => {
    for (const hands of ['one', 'two'] as const) {
      const r = orientationOf([], hands);
      expect(r.orientation).toBe('none');
      expect(r.decision).toMatchObject({ kind: 'uncertain' });
    }
  });

  it('counts the hand raised at the fraction boundary (3 of 10 frames) as used, and 2 of 10 as not used', () => {
    const run = (raised: number): Orientation => orientationOf(Array.from({ length: 10 }, (_v, i) => frameOfStep({ r: i < raised ? 'raised' : 'lowered', l: 'lowered', hips: true })), 'one').orientation;
    expect(run(3)).toBe('right');
    expect(run(2)).toBe('none');
  });

  it('ignores a frame without hips, since the hip line is the reference', () => {
    const noHips = Array.from({ length: 8 }, () => frameOfStep({ r: 'raised', l: 'lowered', hips: false }));
    expect(orientationOf(noHips, 'one').decision).toMatchObject({ kind: 'uncertain' });
  });
});

describe('P9: left-handed signing and one hand against two (Req 4.4, 8.1 to 8.3)', () => {
  const path = fc.array(fc.constantFrom<Zone>('forehead', 'chin', 'chest', 'neutral'), { minLength: 4, maxLength: 12 });
  const where = (z: Zone): Point3 => (z === 'neutral' ? P(0.9, 0.9) : (A[z] as Point3));

  it('P9: a one-handed attempt that is the mirror of another gets the mirrored decision, and judging the frames it asks for gives the same verdict', () => {
    fc.assert(
      fc.property(path, fc.constantFrom<Zone>('forehead', 'chin', 'chest', 'neutral'), (zones, expected) => {
        // The right hand makes the sign; the mirror attempt has the left hand make it.
        const right: NormalisedFrame[] = zones.map((z) => withRight(where(z)));
        const left = right.map(mirrorFrame);
        const dRight = orientationOf(right, 'one');
        const dLeft = orientationOf(left, 'one');
        expect([dRight.orientation, dLeft.orientation]).toEqual(['right', 'left']);
        expect(dRight.decision).toEqual({ kind: 'judge', mirrored: false });
        expect(dLeft.decision).toEqual({ kind: 'judge', mirrored: true });
        // What the caller judges is the same frames in both cases, so the verdict is the same.
        const judged = left.map(mirrorFrame);
        expect(judged).toEqual(right);
        expect(locationVerdict(judged, expected)).toEqual(locationVerdict(right, expected));
      }),
    );
  });

  it('P9: both hands raised in a one-handed sign is the hand-count mistake, never judged and never correct', () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: 12 }), (n) => {
        const frames = Array.from({ length: n }, () => bodyFrame({ at: { [IX.wristR]: RAISED_R, [IX.wristL]: RAISED_L } }));
        const r = orientationOf(frames, 'one');
        expect(r.orientation).toBe('both');
        expect(r.decision).toEqual({ kind: 'hand-count', expected: 'one', actual: 'two' });
      }),
    );
  });

  it('P9: both hands raised in a two-handed sign is judged as recorded, with no mirroring (ties go to the right)', () => {
    const frames = Array.from({ length: 5 }, () => bodyFrame({ at: { [IX.wristR]: RAISED_R, [IX.wristL]: RAISED_L } }));
    expect(orientationOf(frames, 'two').decision).toEqual({ kind: 'judge', mirrored: false });
    // Raised in the same way, mirroring does not change that.
    expect(orientationOf(frames.map(mirrorFrame), 'two').decision).toEqual({ kind: 'judge', mirrored: false });
  });

  it('P9: only one hand raised in a two-handed sign is a mistake when both were seen, and an unseen notice when one was not', () => {
    const one = Array.from({ length: 5 }, () => bodyFrame({ at: { [IX.wristR]: RAISED_R } }));
    expect(orientationOf(one, 'two').decision).toEqual({ kind: 'hand-count', expected: 'two', actual: 'one' });
    const hidden = Array.from({ length: 5 }, () => bodyFrame({ at: { [IX.wristR]: RAISED_R }, seen: { [IX.wristL]: 0.1 } }));
    expect(orientationOf(hidden, 'two').decision).toEqual({ kind: 'uncertain', unseen: [{ feature: 'hand', bodyPart: 'left hand' }] });
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------------------------------------------------------------------------------

const ANCHORED = ['forehead', 'chin', 'chest'] as const;
type Anchored = (typeof ANCHORED)[number];
const refZone = (w: Point3): Zone => {
  const d = ANCHORED.map((z) => dist(w, A[z] as Point3));
  const best = d.indexOf(Math.min(...d));
  return (d[best] as number) <= TOL ? (ANCHORED[best] as Anchored) : 'neutral';
};
const dMin = (w: Point3): number => Math.min(...ANCHORED.map((z) => dist(w, A[z] as Point3)));

/** A point at distance `r` from `from`, in the direction `angle` (in the x-y plane). */
const around = (from: Point3, r: number, angle: number): Point3 => P(from.x + r * Math.cos(angle), from.y + r * Math.sin(angle), from.z);
const angle = fc.double({ min: 0, max: 2 * Math.PI, noNaN: true });
const anchoredZone = fc.constantFrom<Anchored>(...ANCHORED);
const framesAt = (ws: readonly Point3[]): NormalisedFrame[] => ws.map((w) => withRight(w));
const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });

describe('anchors and zoneOf (Req 4.5)', () => {
  it('works the anchors out from the nose, the mouth and the shoulders of the same frame', () => {
    const got = anchorsOf(bodyFrame());
    for (const z of ANCHORED) {
      expect(got?.[z].x).toBeCloseTo(A[z].x, 12);
      expect(got?.[z].y).toBeCloseTo(A[z].y, 12);
    }
  });

  it('follows a learner who leans: moving the head and shoulders together moves the anchors with them', () => {
    fc.assert(
      fc.property(range(-1, 1), range(-1, 1), (dx, dy) => {
        const shift = (p: Point3): Point3 => P(p.x + dx, p.y + dy, p.z);
        const base = bodyFrame();
        const moved = bodyFrame({ at: Object.fromEntries([IX.nose, IX.mouthL, IX.mouthR, IX.shoulderL, IX.shoulderR].map((i) => [i, shift(base.mode === 'body' ? (base.pose[i] as Point3) : P(0, 0))])) });
        const a0 = anchorsOf(base);
        const a1 = anchorsOf(moved);
        for (const z of ANCHORED) {
          expect((a1?.[z].x ?? 0) - (a0?.[z].x ?? 0)).toBeCloseTo(dx, 9);
          expect((a1?.[z].y ?? 0) - (a0?.[z].y ?? 0)).toBeCloseTo(dy, 9);
        }
      }),
    );
  });

  it('has no anchors, and does not count the frame, when the nose, the mouth, a shoulder, the wrist or the elbow is below CONFIDENCE_THRESHOLD', () => {
    for (const i of [IX.nose, IX.mouthL, IX.mouthR, IX.shoulderL, IX.shoulderR, IX.wristR, IX.elbowR]) {
      const f = bodyFrame({ seen: { [i]: 0.2 } });
      expect(anchorsOf(f), String(i)).toBeNull();
      expect(hasLocation(f)).toBe(false);
    }
    expect(hasLocation(bodyFrame())).toBe(true);
    expect(hasLocation({ mode: 'hand', t: 0, confidence: 1, hands: { right: [P(0, 0, 0)] } })).toBe(false);
    expect(locationParts().map((p) => p.source)).toEqual(Array(7).fill('pose'));
  });

  it('P14: zoneOf equals an independent distance table (nearest anchor within the radius, else neutral; ties go to the earlier zone)', () => {
    fc.assert(
      fc.property(point, (w) => {
        const anchors = anchorsOf(bodyFrame());
        expect(zoneOf(w, anchors!)).toBe(refZone(w));
        const d = distancesTo(w, anchors!);
        expect(d.chin).toBeCloseTo(dist(w, A.chin), 9);
      }),
    );
    for (const z of ANCHORED) expect(zoneOf(A[z], anchorsOf(bodyFrame())!)).toBe(z);
    expect(zoneOf(P(0.9, 0.9), anchorsOf(bodyFrame())!)).toBe('neutral');
  });
});

describe('P14: locationVerdict (Req 4.5, 4.9)', () => {
  it('P14: a match when at least a third of the frames are in the expected zone, whatever the rest do', () => {
    fc.assert(
      fc.property(anchoredZone, fc.integer({ min: 3, max: 12 }), fc.array(point, { minLength: 12, maxLength: 12 }), fc.array(fc.tuple(range(0, 0.1), angle), { minLength: 12, maxLength: 12 }), (expected, n, others, offs) => {
        const need = Math.ceil(MIN_FRACTION * n);
        const ws = Array.from({ length: n }, (_v, i) => (i < need ? around(A[expected], offs[i]![0], offs[i]![1]) : others[i]!));
        expect(locationVerdict(framesAt(ws), expected)).toEqual({ status: 'match' });
      }),
    );
  });

  it('P14: a mistake when no frame is within the radius plus the margin of the expected anchor; `actual` is the most frequent zone', () => {
    fc.assert(
      fc.property(anchoredZone, fc.array(point, { minLength: 3, maxLength: 12 }), (expected, ws) => {
        fc.pre(ws.every((w) => dist(w, A[expected]) > TOL + MARGIN + 0.01));
        const got = locationVerdict(framesAt(ws), expected);
        const counts = new Map<Zone, number>();
        for (const w of ws) counts.set(refZone(w), (counts.get(refZone(w)) ?? 0) + 1);
        const order: Zone[] = ['forehead', 'chin', 'chest', 'neutral'];
        const actual = order.filter((z) => z !== expected).reduce((best, z) => ((counts.get(z) ?? 0) > (counts.get(best) ?? 0) ? z : best), order.find((z) => z !== expected) as Zone);
        expect(got).toEqual({ status: 'mismatch', expected, actual });
      }),
    );
  });

  it('P14: uncertain when no frame is in the zone but some frame is inside the margin (too close to the edge to call)', () => {
    fc.assert(
      fc.property(anchoredZone, fc.array(fc.tuple(range(TOL + 0.01, TOL + MARGIN - 0.01), angle), { minLength: 3, maxLength: 12 }), (expected, polar) => {
        const ws = polar.map(([r, a]) => around(A[expected], r, a));
        // A point this close to the expected anchor can sit nearer another anchor, but never inside the expected zone.
        fc.pre(ws.every((w) => refZone(w) !== expected));
        expect(locationVerdict(framesAt(ws), expected)).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('P14: the expected zone `neutral` has no anchor: far from every anchor is a match, near an edge is uncertain, deep inside a zone is a mistake', () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: 12 }), fc.array(fc.tuple(angle, range(TOL + 0.02, 1.5)), { minLength: 12, maxLength: 12 }), (n, polar) => {
        const far = polar.map(([a, r]) => around(A.chest, r, a)).filter((w) => dMin(w) > TOL + 0.01);
        fc.pre(far.length >= 12 - 4);
        const ws = far.slice(0, Math.min(n, far.length));
        fc.pre(ws.length >= 3);
        expect(locationVerdict(framesAt(ws), 'neutral')).toEqual({ status: 'match' });
      }),
    );
    fc.assert(
      fc.property(anchoredZone, fc.array(fc.tuple(range(TOL - MARGIN + 0.01, TOL - 0.01), angle), { minLength: 3, maxLength: 10 }), (z, polar) => {
        expect(locationVerdict(framesAt(polar.map(([r, a]) => around(A[z], r, a))), 'neutral')).toEqual({ status: 'uncertain' });
      }),
    );
    fc.assert(
      fc.property(anchoredZone, fc.array(fc.tuple(range(0, TOL - MARGIN - 0.01), angle), { minLength: 3, maxLength: 10 }), (z, polar) => {
        const ws = polar.map(([r, a]) => around(A[z], r, a));
        expect(locationVerdict(framesAt(ws), 'neutral')).toEqual({ status: 'mismatch', expected: 'neutral', actual: z });
      }),
    );
  });

  it('P14: a mistake never names the expected zone as `actual`, and never happens when any frame is in the expected zone', () => {
    fc.assert(
      fc.property(fc.constantFrom<Zone>('forehead', 'chin', 'chest', 'neutral'), fc.array(point, { minLength: 1, maxLength: 12 }), (expected, ws) => {
        const got = locationVerdict(framesAt(ws), expected);
        if (got.status === 'mismatch') {
          expect(got.actual).not.toBe(expected);
          expect(ws.some((w) => refZone(w) === expected)).toBe(false);
        }
        if (ws.some((w) => refZone(w) === expected)) expect(got.status).not.toBe('mismatch');
      }),
    );
  });

  it('ignores frames that have no anchors, and with none left is uncertain', () => {
    fc.assert(
      fc.property(anchoredZone, fc.array(point, { minLength: 0, maxLength: 8 }), fc.integer({ min: 0, max: 4 }), (expected, ws, hidden) => {
        const plain = locationVerdict(framesAt(ws), expected);
        const withHidden = [...framesAt(ws), ...Array.from({ length: hidden }, () => withRight(A[expected], { seen: { [IX.nose]: 0 } }))];
        expect(locationVerdict(withHidden, expected)).toEqual(plain);
      }),
    );
    expect(locationVerdict([], 'chin')).toEqual({ status: 'uncertain' });
    expect(locationVerdict([withRight(A.chin, { seen: { [IX.mouthL]: 0 } })], 'chin')).toEqual({ status: 'uncertain' });
  });

  it('does not read the hands: hand flags and hand landmarks never change the verdict (Req 6.2)', () => {
    fc.assert(
      fc.property(anchoredZone, fc.array(point, { minLength: 1, maxLength: 8 }), (expected, ws) => {
        const plain = locationVerdict(framesAt(ws), expected);
        const noisy = ws.map((w) => withRight(w, { handFlags: { left: 'overlap', right: 'held' }, hands: { left: [P(5, 5, 5)], right: [P(-5, -5, -5)] } }));
        expect(locationVerdict(noisy, expected)).toEqual(plain);
      }),
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// Contact
// ---------------------------------------------------------------------------------------------------------------------------------------------------

describe('P18: contact from the pose wrists (Req 6.6)', () => {
  const MAX = POSE_CONTACT_DISTANCE;
  const pair = (gap: number, a: number, o: { seenL?: number; seenR?: number; messy?: boolean } = {}): NormalisedFrame => {
    const r = P(-0.2, 0.5);
    return bodyFrame({
      at: { [IX.wristR]: r, [IX.wristL]: around(r, gap, a) },
      seen: { [IX.wristL]: o.seenL ?? 1, [IX.wristR]: o.seenR ?? 1 },
      ...(o.messy ? { handFlags: { left: 'overlap', right: 'overlap' }, hands: { left: [P(7, 7, 7)], right: [P(-7, -7, -7)] } } : {}),
    });
  };

  it('P18: wrists within the contact distance are contact, the same with garbage hand landmarks and overlap flags', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(range(0, MAX - 0.01), angle), { minLength: 1, maxLength: 10 }), (polar) => {
        const plain = contactVerdict(polar.map(([g, a]) => pair(g, a)));
        const messy = contactVerdict(polar.map(([g, a]) => pair(g, a, { messy: true })));
        expect(plain).toEqual({ status: 'match' });
        expect(messy).toEqual(plain);
      }),
    );
  });

  it('P18: a wrist below CONFIDENCE_THRESHOLD gives uncertain, never a mistake, however far apart the wrists look', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(range(0, 3), angle), { minLength: 1, maxLength: 10 }), fc.constantFrom('left', 'right', 'both'), range(0, 0.49), (polar, which, v) => {
        const seen = { seenL: which === 'right' ? 1 : v, seenR: which === 'left' ? 1 : v };
        expect(contactVerdict(polar.map(([g, a]) => pair(g, a, seen)))).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('P18: apart in every frame, with both wrists seen, is a mistake; frames in the margin make it uncertain; contact in any frame wins', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(range(MAX + 0.1 + 0.02, 3), angle), { minLength: 1, maxLength: 10 }), (polar) => {
        expect(contactVerdict(polar.map(([g, a]) => pair(g, a)))).toEqual({ status: 'mismatch' });
        expect(contactVerdict([...polar.map(([g, a]) => pair(g, a)), pair(MAX + 0.05, 0)])).toEqual({ status: 'uncertain' });
        expect(contactVerdict([...polar.map(([g, a]) => pair(g, a)), pair(MAX + 0.05, 0), pair(0.1, 0)])).toEqual({ status: 'match' });
      }),
    );
  });

  it('is uncertain with no frames, and honours a different maximum distance', () => {
    expect(contactVerdict([])).toEqual({ status: 'uncertain' });
    expect(contactVerdict([pair(0.5, 0)], 0.6)).toEqual({ status: 'match' });
    expect(contactVerdict([pair(0.5, 0)], 0.2)).toEqual({ status: 'mismatch' });
  });
});

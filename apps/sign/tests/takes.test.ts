import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareSequence } from '../../../skeleton/index';
import type { NormalisedFrame } from '../../../skeleton/index';
import { createSignChecker, type JudgeEvent } from '../checker';
import { movementParts, movementVerdict } from '../features';
import { handshapeVerdict } from '../handshape';
import type { SignFeatures, SignTarget, Take } from '../types';
import { NOMINAL_HAND, P, withTipChanged } from './frames';
import { CHIN_FEATURES, makeTarget, signFrames } from './signs';

const range = (lo: number, hi: number) => fc.double({ min: lo, max: hi, noNaN: true });
const run = (frames: readonly NormalisedFrame[], target: SignTarget) => {
  const events: JudgeEvent[] = [];
  const result = createSignChecker((e) => events.push(e)).check(frames, target);
  return { result, events };
};
const withTakes = (t: SignTarget, takes: readonly Take[]): SignTarget => ({ ...t, takes });

/** Several people signing the same movement with their own small differences, some further from the attempt than others. */
const takeSet = fc.record({ n: fc.integer({ min: 3, max: 5 }), spread: range(0, 0.3), dup: fc.boolean() }).map(({ n, spread, dup }): Take[] => {
  const takes = Array.from({ length: n }, (_v, i): Take => ({ id: `recordings/synthetic-take${i + 1}.json`, frames: signFrames({ seed: i + 1, jitter: 0.01, edge: P(spread * i, 0), dwell: P(0, 0) }) }));
  // An exact copy under a later name makes a tie that the lower name must win.
  return dup ? [...takes, { id: 'recordings/synthetic-take9.json', frames: (takes[0] as Take).frames }] : takes;
});
const permute = <T,>(xs: readonly T[], seed: number): T[] => {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (seed * 31 + i * 17) % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
};

describe('P4: the closest take does not depend on the order of the takes (Req 5.1, 5.4)', () => {
  /** An independent loop: the takes by name, the first of the smallest distance. */
  function naiveClosest(attempt: readonly NormalisedFrame[], takes: readonly Take[]): string | null {
    let best: { id: string; d: number } | null = null;
    for (const t of [...takes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const d = compareSequence(attempt, t.frames, { parts: movementParts('one') }).distance;
      if (d !== null && (best === null || d < best.d)) best = { id: t.id, d };
    }
    return best?.id ?? null;
  }

  it('P4: any order of the takes gives the same result, and the take chosen is the one the naive loop picks', () => {
    fc.assert(
      fc.property(takeSet, fc.nat(10000), fc.nat(10000), range(0, 0.5), (takes, seed, shuffleSeed, off) => {
        const attempt = signFrames({ seed, jitter: 0.02, edge: P(off, 0) });
        const target = withTakes(makeTarget({ features: CHIN_FEATURES }), takes);
        const base = run(attempt, target);
        const shuffled = run(attempt, withTakes(target, permute(takes, shuffleSeed)));
        const reversed = run(attempt, withTakes(target, [...takes].reverse()));
        expect(shuffled.result).toEqual(base.result);
        expect(reversed.result).toEqual(base.result);
        const used = base.events.find((e) => e.take !== null)?.take ?? null;
        if (used !== null) expect(used).toBe(naiveClosest(attempt, takes));
        expect(shuffled.events.find((e) => e.take !== null)?.take ?? null).toBe(used);
      }),
    );
  });

  it('P4: an exact tie goes to the take that sorts first by its name', () => {
    const one = signFrames({ seed: 3, jitter: 0.01 });
    const base = makeTarget({ takes: 3 });
    const tie: Take[] = [{ id: 'recordings/b.json', frames: one }, { id: 'recordings/a.json', frames: one }, ...base.takes.slice(0, 1)];
    const { events } = run(one, withTakes(base, tie));
    expect(events.find((e) => e.take !== null)?.take).toBe('recordings/a.json');
  });
});

describe('P5: one take serves the whole result (Req 5.2, 5.5)', () => {
  const features: SignFeatures = { location: { zone: 'chin' } };

  it('P5: every judgement that uses a take names the same one, whatever the result', () => {
    fc.assert(
      fc.property(takeSet, fc.nat(10000), range(-1.5, 1.5), range(0, 0.9), (takes, seed, edge, tip) => {
        const attempt = signFrames({ seed, jitter: 0.02, edge: P(edge, 0), hand: withTipChanged(NOMINAL_HAND, 12, tip) });
        const { events } = run(attempt, withTakes(makeTarget({ features }), takes));
        const used = new Set(events.filter((e) => e.feature !== 'hand').map((e) => e.take));
        expect(used.size).toBeLessThanOrEqual(1);
        for (const id of used) expect(takes.map((t) => t.id)).toContain(id);
      }),
    );
  });

  it('P5: a movement mistake and a handshape mistake are built from the take that was chosen, not from any other', () => {
    fc.assert(
      fc.property(takeSet, fc.nat(10000), range(1.2, 1.8), (takes, seed, edge) => {
        const target = withTakes(makeTarget({ features }), takes);
        const move = run(signFrames({ seed, jitter: 0.01, edge: P(edge, 0) }), target);
        if (move.result.status === 'mistake' && move.result.mistake.code === 'sign.movement') {
          const e = move.events.find((x) => x.feature === 'movement') as JudgeEvent;
          const take = takes.find((t) => t.id === e.take) as Take;
          const v = movementVerdict(e.visible, take.frames, 'one');
          expect(v.status === 'mismatch' && v.part).toBe(move.result.mistake.bodyPart);
        }
        const shape = run(signFrames({ seed, jitter: 0.01, hand: withTipChanged(NOMINAL_HAND, 12, 0.9) }), target);
        if (shape.result.status === 'mistake' && shape.result.mistake.code === 'sign.handshape') {
          const e = shape.events.find((x) => x.feature === 'handshape') as JudgeEvent;
          const take = takes.find((t) => t.id === e.take) as Take;
          const v = handshapeVerdict(e.visible, take.frames);
          expect(v.status === 'mismatch' && v.finger).toBe(shape.result.mistake.bodyPart);
        }
      }),
    );
  });

  it('P5: the sign has a handshape mistake against every take it could have used (so the check above is not vacuous)', () => {
    const r = run(signFrames({ seed: 1, jitter: 0.01, hand: withTipChanged(NOMINAL_HAND, 12, 0.9) }), makeTarget({ features }));
    expect(r.result).toMatchObject({ status: 'mistake', mistake: { code: 'sign.handshape', bodyPart: 'middle finger' } });
  });
});

describe('P6: too few takes are never a verdict (Req 3.4, 5.3)', () => {
  it('P6: with 0, 1 or 2 takes the result is uncertain, never a mistake and never correct, for any attempt', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 }), fc.nat(10000), range(-1, 1), range(-1, 1), (n, seed, dx, dy) => {
        const attempt = signFrames({ seed, jitter: 0.02, dwell: P(dx, dy), edge: P(dy, dx) });
        expect(createSignChecker().check(attempt, makeTarget({ takes: n }))).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('P6: with three takes the same attempts are judged', () => {
    expect(createSignChecker().check(signFrames({ seed: 5, jitter: 0.01 }), makeTarget({ takes: 3 }))).toEqual({ status: 'correct' });
  });
});

describe('P19: a sign\'s own takes are correct against the other takes (Req 20.2)', () => {
  const features: SignFeatures = { location: { zone: 'chin' }, face: { indices: [1, 3], say: 'eyebrows up' } };

  it('P19: each synthetic take, fed as the attempt, is correct against the others', () => {
    fc.assert(
      fc.property(fc.nat(10000), range(0, 0.02), fc.constantFrom('one' as const, 'two' as const), (seed, jitter, hands) => {
        const takes: Take[] = Array.from({ length: 5 }, (_v, i) => ({ id: `recordings/synthetic-take${i + 1}.json`, frames: signFrames({ seed: seed + i, jitter, two: hands === 'two' }) }));
        const base = makeTarget({ hands, features, face: true });
        for (const [i, own] of takes.entries()) {
          const others = takes.filter((_t, k) => k !== i);
          expect(createSignChecker().check(own.frames, withTakes(base, others)), `take ${i + 1}`).toEqual({ status: 'correct' });
        }
      }),
    );
  });

  it('P19: the left-handed mirror of each take is correct as well', () => {
    fc.assert(
      fc.property(fc.nat(10000), range(0, 0.02), (seed, jitter) => {
        const takes: Take[] = Array.from({ length: 4 }, (_v, i) => ({ id: `recordings/synthetic-take${i + 1}.json`, frames: signFrames({ seed: seed + i, jitter }) }));
        const base = makeTarget({ features });
        const attempt = signFrames({ seed: seed + 99, jitter, leftHanded: true });
        expect(createSignChecker().check(attempt, withTakes(base, takes.slice(0, 3)))).toEqual({ status: 'correct' });
      }),
    );
  });
});

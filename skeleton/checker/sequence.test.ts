import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DTW_MATCH_THRESHOLD, MIN_SEQUENCE_FRAMES } from '../constants';
import { frameOf, randomSequence, resample, smoothSequence } from '../../tests/sequences';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { PartSpec } from './landmarks';
import { compareSequence } from './sequence';

const poseOf = (f: NormalisedFrame): readonly Point3[] => (f.mode === 'body' ? f.pose : []);
const part: PartSpec = { name: 'p', source: 'pose', indices: [0, 1] };
const cfg = { parts: [part] };
const dist3 = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Independent reference: naive full-matrix DTW, diagonal doubled, divided by n + m. */
function referenceDtw(a: readonly NormalisedFrame[], b: readonly NormalisedFrame[], indices: readonly number[]): number {
  const n = a.length;
  const m = b.length;
  const c = (i: number, j: number): number => {
    let s = 0;
    for (const k of indices) s += dist3(poseOf(a[i] as NormalisedFrame)[k] as Point3, poseOf(b[j] as NormalisedFrame)[k] as Point3);
    return s / indices.length;
  };
  const D = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const cost = c(i, j);
      if (i === 0 && j === 0) D[i]![j] = 2 * cost;
      else {
        const options: number[] = [];
        if (i > 0 && j > 0) options.push(D[i - 1]![j - 1]! + 2 * cost);
        if (i > 0) options.push(D[i - 1]![j]! + cost);
        if (j > 0) options.push(D[i]![j - 1]! + cost);
        D[i]![j] = Math.min(...options);
      }
    }
  }
  return D[n - 1]![m - 1]! / (n + m);
}

describe('compareSequence against a naive reference (band disabled)', () => {
  it('matches on fixed small inputs', () => {
    const a = [0, 1, 2, 3, 3, 4, 5, 6, 7].map((x) => frameOf([{ x, y: 0, z: 0 }, { x: 0, y: x, z: 0 }]));
    const b = [0, 2, 3, 4, 5, 5, 6, 8, 9, 9].map((x) => frameOf([{ x, y: 0, z: 0 }, { x: 0, y: x, z: 0 }]));
    const r = compareSequence(a, b, { ...cfg, bandFraction: 1 });
    expect(r.distance).toBeCloseTo(referenceDtw(a, b, [0, 1]), 12);
  });

  it('matches on random small inputs', () => {
    fc.assert(
      fc.property(randomSequence(2, MIN_SEQUENCE_FRAMES, 12), randomSequence(2, MIN_SEQUENCE_FRAMES, 12), (a, b) => {
        fc.pre(a.length / b.length >= 0.5 && a.length / b.length <= 2);
        const r = compareSequence(a, b, { ...cfg, bandFraction: 1, matchThreshold: Infinity });
        return r.distance !== null && Math.abs(r.distance - referenceDtw(a, b, [0, 1])) < 1e-9;
      }),
    );
  });
});

describe('P16 DTW self-distance is zero', () => {
  it('holds', () => {
    fc.assert(
      fc.property(randomSequence(2, MIN_SEQUENCE_FRAMES, 30), (s) => {
        const r = compareSequence(s, s, cfg);
        return r.distance === 0 && r.status === 'match';
      }),
    );
  });
});

describe('P17 time stretch is a match', () => {
  it('holds for stretch factors 0.5 to 2 by linear resampling', () => {
    fc.assert(
      fc.property(smoothSequence(2, 16, 60), fc.double({ min: 0.5, max: 2, noNaN: true }), (s, factor) => {
        const stretched = resample(s, Math.round(s.length * factor));
        const r = compareSequence(stretched, s, cfg);
        const back = compareSequence(s, stretched, cfg);
        return r.status === 'match' && back.status === 'match';
      }),
    );
  });
});

describe('P18 DTW distance is symmetric', () => {
  it('holds', () => {
    fc.assert(
      fc.property(randomSequence(2, MIN_SEQUENCE_FRAMES, 24), randomSequence(2, MIN_SEQUENCE_FRAMES, 24), (a, b) => {
        fc.pre(a.length / b.length >= 0.5 && a.length / b.length <= 2);
        const x = compareSequence(a, b, { ...cfg, matchThreshold: Infinity });
        const y = compareSequence(b, a, { ...cfg, matchThreshold: Infinity });
        return x.distance !== null && y.distance !== null && Math.abs(x.distance - y.distance) < 1e-9;
      }),
    );
  });
});

describe('compareSequence examples', () => {
  const line = (n: number, f: (i: number) => number): NormalisedFrame[] =>
    Array.from({ length: n }, (_, i) => frameOf([{ x: f(i), y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]));

  it('too few learner frames is uncertain, not a mismatch', () => {
    const r = compareSequence(line(MIN_SEQUENCE_FRAMES - 1, () => 0), line(20, () => 5), cfg);
    expect(r).toMatchObject({ status: 'uncertain', reason: 'too-short', distance: null });
    expect(compareSequence(line(MIN_SEQUENCE_FRAMES, () => 0), line(MIN_SEQUENCE_FRAMES, () => 0), cfg).status).toBe('match');
  });

  it('ratio gate: exactly 2 is allowed, 2 plus one frame is a timing mismatch; same for 0.5', () => {
    const flat = (n: number): NormalisedFrame[] => line(n, () => 0);
    expect(compareSequence(flat(32), flat(16), cfg).status).toBe('match');
    expect(compareSequence(flat(33), flat(16), cfg)).toMatchObject({ status: 'mismatch', reason: 'timing' });
    expect(compareSequence(flat(16), flat(32), cfg).status).toBe('match');
    expect(compareSequence(flat(16), flat(33), cfg)).toMatchObject({ status: 'mismatch', reason: 'timing' });
  });

  it('distance bands: match, uncertain, mismatch', () => {
    const base = line(10, () => 0);
    // Landmark 0 offset by d, landmark 1 unchanged: mean distance is d / 2 for every cell.
    const shifted = (d: number): NormalisedFrame[] => line(10, () => d);
    expect(compareSequence(shifted(2 * DTW_MATCH_THRESHOLD), base, cfg).status).toBe('match');
    expect(compareSequence(shifted(2 * (DTW_MATCH_THRESHOLD + 0.05)), base, cfg).status).toBe('uncertain');
    expect(compareSequence(shifted(2 * (DTW_MATCH_THRESHOLD + 0.2)), base, cfg).status).toBe('mismatch');
  });

  it('a mismatch reports per-part contributions that name the differing part and sum to the distance', () => {
    const two: PartSpec[] = [{ name: 'left hand', source: 'pose', indices: [0] }, { name: 'right hand', source: 'pose', indices: [1] }];
    const mk = (dx: number): NormalisedFrame[] => Array.from({ length: 10 }, () => frameOf([{ x: 0, y: 0, z: 0 }, { x: dx, y: 0, z: 0 }]));
    const r = compareSequence(mk(2), mk(0), { parts: two });
    expect(r.status).toBe('mismatch');
    const left = r.contributions.find((c) => c.part === 'left hand')?.contribution;
    const right = r.contributions.find((c) => c.part === 'right hand')?.contribution;
    expect(left).toBeCloseTo(0, 12);
    expect(right).toBeGreaterThan(0.5);
    expect((left as number) + (right as number)).toBeCloseTo(r.distance as number, 9);
  });

  it('missing landmarks are uncertain', () => {
    const r = compareSequence(line(10, () => 0), line(10, () => 0), { parts: [{ name: 'x', source: 'face', indices: [0] }] });
    expect(r).toMatchObject({ status: 'uncertain', reason: 'missing-landmarks' });
  });
});

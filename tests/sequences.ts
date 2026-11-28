import fc from 'fast-check';
import type { NormalisedFrame, Point3 } from '../skeleton/types/frame';

export const frameOf = (pose: readonly Point3[], t = 0): NormalisedFrame => ({ mode: 'body', t, confidence: 1, pose });

const num = fc.double({ min: -2, max: 2, noNaN: true, noDefaultInfinity: true });
export const point: fc.Arbitrary<Point3> = fc.record({ x: num, y: num, z: num });

/** Arbitrary frame with `k` pose landmarks. */
export const randomFrame = (k: number): fc.Arbitrary<NormalisedFrame> =>
  fc.array(point, { minLength: k, maxLength: k }).map((p) => frameOf(p));

export const randomSequence = (k: number, min: number, max: number): fc.Arbitrary<NormalisedFrame[]> =>
  fc.array(randomFrame(k), { minLength: min, maxLength: max });

/** Smooth sequence: each landmark moves by at most `step` per axis per frame. */
export const smoothSequence = (k: number, min: number, max: number, step = 0.08): fc.Arbitrary<NormalisedFrame[]> =>
  fc
    .tuple(
      fc.array(point, { minLength: k, maxLength: k }),
      fc.integer({ min, max }).chain((n) =>
        fc.array(fc.array(fc.record({ x: fc.double({ min: -step, max: step, noNaN: true }), y: fc.double({ min: -step, max: step, noNaN: true }), z: fc.double({ min: -step, max: step, noNaN: true }) }), { minLength: k, maxLength: k }), { minLength: n - 1, maxLength: n - 1 }),
      ),
    )
    .map(([start, steps]) => {
      const frames = [frameOf(start)];
      let cur = start;
      for (const s of steps) {
        cur = cur.map((p, i) => ({ x: p.x + (s[i] as Point3).x, y: p.y + (s[i] as Point3).y, z: p.z + (s[i] as Point3).z }));
        frames.push(frameOf(cur));
      }
      return frames;
    });

/** Linear-interpolation resample of a sequence to `m` frames. */
export function resample(frames: readonly NormalisedFrame[], m: number): NormalisedFrame[] {
  const n = frames.length;
  const out: NormalisedFrame[] = [];
  for (let k = 0; k < m; k++) {
    const pos = m === 1 ? 0 : (k * (n - 1)) / (m - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, n - 1);
    const f = pos - lo;
    const a = (frames[lo] as Extract<NormalisedFrame, { mode: 'body' }>).pose;
    const b = (frames[hi] as Extract<NormalisedFrame, { mode: 'body' }>).pose;
    out.push(frameOf(a.map((p, i) => ({ x: p.x + f * ((b[i] as Point3).x - p.x), y: p.y + f * ((b[i] as Point3).y - p.y), z: p.z + f * ((b[i] as Point3).z - p.z) }))));
  }
  return out;
}

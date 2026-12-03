import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_SPARK_COUNT } from '../board/constants';
import { sparkPositions } from './sparks';

const rectArb = fc.record({ x: fc.integer({ min: -500, max: 500 }), y: fc.integer({ min: -500, max: 500 }), w: fc.integer({ min: 0, max: 2000 }), h: fc.integer({ min: 0, max: 2000 }) });

describe('sparkPositions (screens-look)', () => {
  it('gives LOOK_SPARK_COUNT sparks, all inside the rectangle, the same for the same seed', () => {
    fc.assert(
      fc.property(fc.integer(), rectArb, (seed, r) => {
        const a = sparkPositions(seed, r);
        expect(a).toHaveLength(LOOK_SPARK_COUNT);
        for (const p of a) {
          expect(p.x).toBeGreaterThanOrEqual(r.x);
          expect(p.x).toBeLessThanOrEqual(r.x + r.w);
          expect(p.y).toBeGreaterThanOrEqual(r.y);
          expect(p.y).toBeLessThanOrEqual(r.y + r.h);
        }
        expect(sparkPositions(seed, r)).toEqual(a);
      }),
    );
  });

  it('differs between seeds (it is not a constant)', () => {
    const r = { x: 0, y: 0, w: 1000, h: 1000 };
    expect(sparkPositions(1, r)).not.toEqual(sparkPositions(2, r));
  });
});

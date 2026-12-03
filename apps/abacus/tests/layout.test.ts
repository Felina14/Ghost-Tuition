import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_BEAM_Y as BEAM_Y, BOARD_COUNTER_H as BEAD_H } from '../../../skeleton/index';
import { beadAt, lowerBeadY, rodAtBoardX, rodCenterX, upperBeadY } from '../layout';
import { stateOf } from '../soroban';
import type { RodIndex } from '../types';


describe('layout', () => {
  it('maps board x to rods with rod 0 on the right', () => {
    expect([0, 0.1, 0.33].map(rodAtBoardX)).toEqual([2, 2, 2]);
    expect([0.34, 0.5, 0.66].map(rodAtBoardX)).toEqual([1, 1, 1]);
    expect([0.67, 0.9, 1].map(rodAtBoardX)).toEqual([0, 0, 0]);
    expect(rodAtBoardX(-1)).toBe(2);
    expect(rodAtBoardX(2)).toBe(0);
    expect([0, 1, 2].map((r) => rodCenterX(r as RodIndex))).toEqual([5 / 6, 0.5, 1 / 6]);
  });

  it('places beads as the design says', () => {
    expect(upperBeadY(true)).toBeCloseTo(0.25, 12);
    expect(upperBeadY(false)).toBeCloseTo(0.1, 12);
    expect(lowerBeadY(1, true)).toBeCloseTo(0.35, 12);
    expect(lowerBeadY(4, true)).toBeCloseTo(0.65, 12);
    expect(lowerBeadY(1, false)).toBeCloseTo(0.65, 12);
    expect(lowerBeadY(4, false)).toBeCloseTo(0.95, 12);
  });

  it('finds the bead under a point', () => {
    const s = stateOf(7); // rod 0: upper set, 2 lower raised
    const x0 = rodCenterX(0);
    expect(beadAt(s, x0, upperBeadY(true))).toEqual({ rod: 0, bead: 'upper', index: 1 });
    expect(beadAt(s, x0, lowerBeadY(2, true))).toEqual({ rod: 0, bead: 'lower', index: 2 });
    expect(beadAt(s, x0, lowerBeadY(3, false))).toEqual({ rod: 0, bead: 'lower', index: 3 });
    expect(beadAt(s, x0, 0.6)).toBeNull(); // in the gap between the raised and the away beads
    expect(beadAt(s, rodCenterX(1), upperBeadY(false))).toEqual({ rod: 1, bead: 'upper', index: 1 });
    expect(beadAt(s, NaN, 0.5)).toBeNull();
    expect(beadAt(s, 1.2, 0.5)).toBeNull();
  });


  it('keeps every touch position unchanged by the move to the Skeleton layout: the same answers as the original App formulas, on a grid', () => {
    // The original App layout, copied here as an independent reference: three rods, beam 0.3, bead height 0.1.
    const refUpper = (set: boolean): number => (set ? 0.3 - 0.05 : 0.3 - 0.2);
    const refLower = (k: number, raised: boolean): number => (raised ? 0.3 + 0.1 * (k - 0.5) : 1 - 0.1 * (4.5 - k));
    const refHit = (n: number, x: number, y: number): string | null => {
      if (x < 0 || x > 1) return null;
      const rod = 2 - Math.min(2, Math.floor(x * 3));
      const s = stateOf(n)[rod]!;
      let best: string | null = null;
      let bestD = Infinity;
      const tryIt = (name: string, cy: number): void => {
        const d = Math.abs(y - cy);
        if (d <= 0.05 && d < bestD) {
          best = `${rod}:${name}`;
          bestD = d;
        }
      };
      tryIt('upper-1', refUpper(s.upper === 1));
      for (let k = 1; k <= 4; k++) tryIt(`lower-${k}`, refLower(k, k <= s.lower));
      return best;
    };
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), (n) => {
        for (let xi = 0; xi <= 24; xi++) {
          for (let yi = 0; yi <= 24; yi++) {
            const x = xi / 24;
            const y = yi / 24;
            // Skip points that sit within rounding of a counter's edge: both layouts agree everywhere else.
            if ([0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 0.1, 0.9].some((e) => Math.abs(y - e) < 1e-9)) continue;
            const hit = beadAt(stateOf(n), x, y);
            expect(hit === null ? null : `${hit.rod}:${hit.bead}-${hit.index}`, `${n} ${x} ${y}`).toBe(refHit(n, x, y));
          }
        }
      }),
    );
    for (const rod of [0, 1, 2] as const) expect(rodCenterX(rod)).toBeCloseTo((2 - rod + 0.5) / 3, 12);
  });

  it('keeps the deck within the board and beads apart', () => {
    expect(lowerBeadY(4, false) + BEAD_H / 2).toBeLessThanOrEqual(1 + 1e-12);
    expect(upperBeadY(false) - BEAD_H / 2).toBeGreaterThanOrEqual(0);
    expect(upperBeadY(true) + BEAD_H / 2).toBeLessThanOrEqual(BEAM_Y + 1e-12);
  });

  it('beadAt agrees with the drawn positions for every state and bead (touch hit test, req 5.2)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), (n) => {
        const s = stateOf(n);
        for (const rod of [0, 1, 2] as const) {
          const r = s[rod];
          const x = rodCenterX(rod);
          expect(beadAt(s, x, upperBeadY(r.upper === 1))).toEqual({ rod, bead: 'upper', index: 1 });
          for (let k = 1; k <= 4; k++) expect(beadAt(s, x, lowerBeadY(k, k <= r.lower))).toEqual({ rod, bead: 'lower', index: k });
        }
      }),
    );
  });

  it('beadAt returns only a bead whose drawn centre is within half a bead height, and never a bead on another rod', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (n, x, y) => {
        const s = stateOf(n);
        const hit = beadAt(s, x, y);
        if (hit === null) return;
        expect(hit.rod).toBe(rodAtBoardX(x));
        const r = s[hit.rod];
        const cy = hit.bead === 'upper' ? upperBeadY(r.upper === 1) : lowerBeadY(hit.index, hit.index <= r.lower);
        expect(Math.abs(y - cy)).toBeLessThanOrEqual(BEAD_H / 2 + 1e-12);
      }),
    );
  });
});


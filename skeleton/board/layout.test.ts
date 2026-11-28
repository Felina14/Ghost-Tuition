import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_BEAM_Y, BOARD_COUNTER_H } from '../constants';
import { columnAtX, columnCenterX, columnWidth, counterAt, counterPositions, lowerCounterY, upperCounterY } from './layout';
import type { CounterColumn } from './types';

const arbColumn: fc.Arbitrary<CounterColumn> = fc.record({ upper: fc.constantFrom(0 as const, 1 as const), lower: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const) });
const arbColumns = fc.array(arbColumn, { minLength: 1, maxLength: 8 });
const unit = fc.double({ min: 0, max: 1, noNaN: true });
const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThan(1e-9);

/** The hand-written table for three columns (Req 5.2): the numbers a person gets from the design, not from the code. */
const THREE = {
  centres: [5 / 6, 1 / 2, 1 / 6], // column 0 is rightmost
  upperSet: 0.25,
  upperAway: 0.1,
  lowerRaised: [0.35, 0.45, 0.55, 0.65],
  lowerAway: [0.65, 0.75, 0.85, 0.95],
};

describe('counter board layout: the hand-written table', () => {
  it('matches the table for three columns', () => {
    THREE.centres.forEach((x, c) => near(columnCenterX(3, c), x));
    near(upperCounterY(true), THREE.upperSet);
    near(upperCounterY(false), THREE.upperAway);
    for (let k = 1; k <= 4; k++) {
      near(lowerCounterY(k, true), THREE.lowerRaised[k - 1] as number);
      near(lowerCounterY(k, false), THREE.lowerAway[k - 1] as number);
    }
    expect([BOARD_BEAM_Y, BOARD_COUNTER_H]).toEqual([0.3, 0.1]);
    near(columnWidth(3), 1 / 3);
  });

  it('puts column 0 on the right: centres fall as the column number rises, and the thirds map to columns 2, 1, 0 left to right', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), (n) => {
        for (let c = 1; c < n; c++) expect(columnCenterX(n, c)).toBeLessThan(columnCenterX(n, c - 1));
        expect(columnAtX(n, 0.9999)).toBe(0);
        expect(columnAtX(n, 0)).toBe(n - 1);
      }),
    );
    expect([0.1, 0.5, 0.9].map((x) => columnAtX(3, x))).toEqual([2, 1, 0]);
    expect([columnAtX(3, -1), columnAtX(3, 2)]).toEqual([2, 0]);
  });

  it('lists the counters in a fixed order: by column, the upper counter first, then the lower counters from the beam', () => {
    const list = counterPositions([{ upper: 1, lower: 2 }, { upper: 0, lower: 0 }]);
    expect(list.map((p) => `${p.column}${p.counter[0]}${p.index}`)).toEqual(['0u1', '0l1', '0l2', '0l3', '0l4', '1u1', '1l1', '1l2', '1l3', '1l4']);
    near(list[0]!.y, 0.25);
    near(list[1]!.y, 0.35);
    near(list[3]!.y, 0.85);
  });
});

describe('A6 (layout part): the board layout (Req 5.2, 20.7)', () => {
  it('finds every counter at the position it is drawn, and no other', () => {
    fc.assert(
      fc.property(arbColumns, (columns) => {
        for (const p of counterPositions(columns)) {
          expect(counterAt(columns, p.x, p.y)).toEqual({ column: p.column, counter: p.counter, index: p.index });
        }
      }),
    );
  });

  it('never matches a point to a counter on another column, and the hit counter is within half a counter height of the point', () => {
    fc.assert(
      fc.property(arbColumns, unit, unit, (columns, x, y) => {
        const hit = counterAt(columns, x, y);
        if (hit === null) return;
        expect(hit.column).toBe(columnAtX(columns.length, x));
        const pos = counterPositions(columns).find((p) => p.column === hit.column && p.counter === hit.counter && p.index === hit.index)!;
        expect(Math.abs(y - pos.y)).toBeLessThanOrEqual(BOARD_COUNTER_H / 2 + 1e-12);
        expect(Math.abs(x - pos.x)).toBeLessThanOrEqual(columnWidth(columns.length) / 2 + 1e-12);
      }),
    );
  });

  it('gives null above and below the board, outside it, and for a point that is not a number', () => {
    fc.assert(
      fc.property(arbColumns, unit, (columns, x) => {
        expect(counterAt(columns, x, -0.2)).toBeNull();
        expect(counterAt(columns, x, 1.2)).toBeNull();
        expect(counterAt(columns, Number.NaN, 0.5)).toBeNull();
        expect(counterAt(columns, x, Number.NaN)).toBeNull();
        expect(counterAt(columns, 1.0001, 0.5)).toBeNull();
        expect(counterAt(columns, -0.0001, 0.5)).toBeNull();
      }),
    );
    expect(counterAt([], 0.5, 0.5)).toBeNull();
  });

  it('gives null between the decks: where no counter of the column is within half a counter height', () => {
    fc.assert(
      fc.property(arbColumns, unit, unit, (columns, x, y) => {
        const c = columnAtX(columns.length, x);
        const near = counterPositions(columns).some((p) => p.column === c && Math.abs(y - p.y) <= BOARD_COUNTER_H / 2);
        if (!near) expect(counterAt(columns, x, y)).toBeNull();
      }),
    );
    // A concrete gap: with every lower counter away, the stretch from just under the beam to the first away counter holds nothing.
    expect(counterAt([{ upper: 0, lower: 0 }], 0.5, 0.45)).toBeNull();
  });

  it('agrees with an independent search that tries every counter of the column, for every point on a grid', () => {
    fc.assert(
      fc.property(arbColumns, (columns) => {
        const n = columns.length;
        for (let xi = 0; xi <= 20; xi++) {
          for (let yi = 0; yi <= 20; yi++) {
            const x = xi / 20;
            const y = yi / 20;
            // Reference: the nearest counter of the column that holds x, by its drawn centre, written out from the table.
            const slot = Math.min(n - 1, Math.floor(x * n)); // from the left
            const col = n - 1 - slot;
            const spec = columns[col] as CounterColumn;
            const centres: Array<[string, number]> = [['upper-1', spec.upper === 1 ? 0.25 : 0.1]];
            for (let k = 1; k <= 4; k++) centres.push([`lower-${k}`, k <= spec.lower ? 0.3 + 0.1 * (k - 0.5) : 1 - 0.1 * (4.5 - k)]);
            let best: string | null = null;
            let bestD = Infinity;
            for (const [name, cy] of centres) {
              const d = Math.abs(y - cy);
              if (d <= 0.05 + 1e-12 && d < bestD - 1e-12) {
                best = name;
                bestD = d;
              }
            }
            const centre = (n - col - 0.5) / n;
            const hit = counterAt(columns, x, y);
            const got = hit === null ? null : `${hit.counter}-${hit.index}`;
            if (Math.abs(x - centre) > 1 / n / 2 + 1e-9) expect(hit).toBeNull();
            // Points that sit exactly on a boundary of a counter or a tie are left to the fixed-order rule; every other point must agree.
            else if (!Number.isFinite(bestD) || Math.abs(bestD - 0.05) > 1e-9) expect(got).toBe(best);
          }
        }
      }),
    );
  });

  it('has no parameter for the preview being mirrored, so mirroring cannot move a counter', () => {
    expect(counterAt.length).toBe(3);
    expect(counterPositions.length).toBe(1);
    expect(columnCenterX.length).toBe(2);
    const cols: CounterColumn[] = [{ upper: 1, lower: 3 }, { upper: 0, lower: 1 }, { upper: 1, lower: 0 }];
    expect(counterPositions([...cols])).toEqual(counterPositions(cols));
    expect(columnCenterX(3, 0)).toBeGreaterThan(columnCenterX(3, 2));
  });
});

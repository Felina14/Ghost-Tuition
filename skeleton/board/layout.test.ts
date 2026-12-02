import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_BEAM_GAP, BOARD_BEAM_Y, BOARD_COUNTER_H } from '../constants';
import { columnAtX, columnCenterX, columnWidth, counterAt, counterPositions, counterRects, lowerCounterY, upperCounterY } from './layout';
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

describe('the beam gap (lean-ui Req 3.13, 9.10): all 1000 states of a three-rod board', () => {
  interface Box { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }
  /**
   * An independent reference for the drawn counters, worked out from the design and not from the code under test:
   * a counter is 0.07 of the board wide per third of a column (70% of 1/3) and 0.09 high (90% of 0.1).
   * Touch positions: the upper counter is at 0.25 when set (0.1 when away); the lower counter k is at 0.3 + 0.1 (k - 0.5) when raised and
   * at 1 - 0.1 (4.5 - k) when away. A counter at the beam is drawn BOARD_BEAM_GAP clear of it by moving it that far less 0.005 (the clear
   * space it already has), away from the beam.
   */
  function reference(value: number): Box[] {
    const digits = [Math.floor(value / 100) % 10, Math.floor(value / 10) % 10, value % 10]; // hundreds, tens, ones
    const out: Box[] = [];
    const move = BOARD_BEAM_GAP - 0.005;
    digits.forEach((d, i) => {
      const column = 2 - i; // column 0 is the rightmost: the ones
      const cx = (3 - column - 0.5) / 3;
      const half = (1 / 3) * 0.7 / 2;
      const box = (cy: number): Box => ({ top: cy - 0.045, bottom: cy + 0.045, left: cx - half, right: cx + half });
      const upperSet = d >= 5;
      out.push(box(upperSet ? 0.25 - move : 0.1));
      for (let k = 1; k <= 4; k++) out.push(box(k <= d % 5 ? 0.3 + 0.1 * (k - 0.5) + move : 1 - 0.1 * (4.5 - k)));
    });
    return out;
  }
  const overlap = (a: Box, b: Box): boolean => a.left < b.right - 1e-12 && b.left < a.right - 1e-12 && a.top < b.bottom - 1e-12 && b.top < a.bottom - 1e-12;
  const columnsOf = (value: number): CounterColumn[] => {
    const d = [value % 10, Math.floor(value / 10) % 10, Math.floor(value / 100) % 10]; // column 0 first
    return d.map((x) => ({ upper: x >= 5 ? 1 : 0, lower: (x % 5) as 0 | 1 | 2 | 3 | 4 }));
  };

  it('draws every counter where the reference says, with no counter touching the beam or another counter', () => {
    for (let value = 0; value <= 999; value++) {
      const rects = counterRects(columnsOf(value));
      const boxes: Box[] = rects.map((r) => ({ top: r.y, bottom: r.y + r.h, left: r.x, right: r.x + r.w }));
      // The code and the reference list the counters in different orders (by column, then upper first), so compare as sets by column.
      const want = reference(value);
      const byColumn = (list: Box[]): string[] => list.map((b) => [b.left, b.top, b.bottom].map((n) => n.toFixed(6)).join(',')).sort();
      expect(byColumn(boxes), `value ${value}`).toEqual(byColumn(want));
      for (const b of boxes) {
        // The beam is the line y = BOARD_BEAM_Y across the board: no counter crosses it, and none is nearer than the gap.
        const distance = b.bottom <= BOARD_BEAM_Y ? BOARD_BEAM_Y - b.bottom : b.top >= BOARD_BEAM_Y ? b.top - BOARD_BEAM_Y : -1;
        expect(distance, `value ${value}`).toBeGreaterThanOrEqual(BOARD_BEAM_GAP - 1e-9);
        expect(b.top).toBeGreaterThanOrEqual(0);
        expect(b.bottom).toBeLessThanOrEqual(1);
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!), `value ${value}: ${i} and ${j}`).toBe(false);
    }
  });

  it('has a gap that is a fraction of a counter, so four lower counters still fit the lower deck', () => {
    expect(BOARD_BEAM_GAP).toBeGreaterThan(0);
    expect(BOARD_BEAM_GAP).toBeLessThan(BOARD_COUNTER_H);
    const raisedBottom = BOARD_BEAM_Y + BOARD_BEAM_GAP + 4 * BOARD_COUNTER_H;
    expect(raisedBottom).toBeLessThan(1);
  });

  it('keeps the touch positions where they were: the gap only moves what is drawn', () => {
    near(upperCounterY(true), 0.25);
    near(lowerCounterY(1, true), 0.35);
  });
});

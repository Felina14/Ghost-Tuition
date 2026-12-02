import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_BEAD_H_PX, LOOK_BEAD_W_PX } from '../constants';
import { intersects, type Rect } from '../stage/rect';
import { boardArb } from '../../tests/fixtures/boardArb';
import { isActive, lookGeometry } from './look';
import type { BoardState } from './types';

const REF: Rect = { x: 100, y: 80, w: 768, h: 504 }; // the 1280x720 frame
const frameArb: fc.Arbitrary<Rect> = fc.record({ x: fc.integer({ min: 0, max: 400 }), y: fc.integer({ min: 0, max: 200 }), w: fc.integer({ min: 200, max: 1000 }), h: fc.integer({ min: 200, max: 800 }) });
const three = (cols: { upper: 0 | 1; lower: 0 | 1 | 2 | 3 | 4 }[]): BoardState => ({
  columns: cols.map((c, i) => ({ ...c, value: 0, label: ['1s', '10s', '100s'][i] as string })),
  inUse: cols.length,
  selected: null,
  highlight: null,
});

describe('lookGeometry beam gap (screens-look P6)', () => {
  it('keeps exactly gap px between an active bead and the beam, and no bead ever touches the beam', () => {
    fc.assert(
      fc.property(frameArb, boardArb(1, 8), (frame, board) => {
        const g = lookGeometry(frame, board);
        const gap = (6 * frame.h) / 504; // the brief's 6 px, scaled; computed here, not read from the module
        expect(g.gap).toBeCloseTo(gap, 9);
        const beamTop = g.beam.y;
        const beamBottom = g.beam.y + g.beam.h;
        for (const b of g.counters) {
          expect(intersects(b.rect, g.beam)).toBe(false);
          const col = board.columns[b.column] as { upper: 0 | 1; lower: number };
          // The counter model, written out here as the independent reference.
          const touching = b.counter === 'upper' ? col.upper === 1 : b.index <= col.lower;
          expect(b.active).toBe(touching);
          if (b.active && b.counter === 'upper') expect(beamTop - (b.rect.y + b.rect.h)).toBeCloseTo(gap, 9);
          if (b.active && b.counter === 'lower' && b.index === 1) expect(b.rect.y - beamBottom).toBeCloseTo(gap, 9);
          // A resting bead is at least one gap away from the beam.
          if (!b.active) {
            const d = b.counter === 'upper' ? beamTop - (b.rect.y + b.rect.h) : b.rect.y - beamBottom;
            expect(d).toBeGreaterThanOrEqual(gap - 1e-9);
          }
        }
      }),
    );
  });

  it('at 1280x720 the gap is 6 px, a bead is 64 by 40 and nothing overlaps within a rod', () => {
    fc.assert(
      fc.property(boardArb(3, 3), (board) => {
        const g = lookGeometry(REF, board);
        expect(g.scale).toBe(1);
        expect(g.gap).toBe(6);
        const beamTop = g.beam.y;
        for (const b of g.counters) {
          expect(b.rect.w).toBe(LOOK_BEAD_W_PX);
          expect(b.rect.h).toBe(LOOK_BEAD_H_PX);
          if (b.active && b.counter === 'upper') expect(beamTop - (b.rect.y + b.rect.h)).toBeCloseTo(6, 9);
        }
        for (const a of g.counters) {
          for (const b of g.counters) {
            if (a !== b && a.column === b.column) expect(intersects(a.rect, b.rect)).toBe(false);
          }
        }
        // Every bead is inside the darker board.
        for (const b of g.counters) {
          expect(b.rect.y).toBeGreaterThanOrEqual(g.inner.y);
          expect(b.rect.y + b.rect.h).toBeLessThanOrEqual(g.inner.y + g.inner.h);
        }
      }),
    );
  });

  it('has the frame 14 px thick and 18 px corners at the reference size', () => {
    const g = lookGeometry(REF, three([{ upper: 0, lower: 0 }]));
    expect(g.inner.x - g.outer.x).toBe(14);
    expect(g.inner.y - g.outer.y).toBe(14);
    expect(g.radius).toBe(18);
    expect(g.beam.h).toBe(14);
  });
});

describe('lookGeometry order and labels (screens-look P10)', () => {
  const board = three([{ upper: 0, lower: 0 }, { upper: 1, lower: 2 }, { upper: 0, lower: 4 }]);
  const g = lookGeometry(REF, board);

  it('reads 100s, 10s, 1s from left to right, with the ones rod (column 0) rightmost', () => {
    const leftToRight = [...g.lines].sort((a, b) => a.x - b.x);
    expect(leftToRight.map((r) => r.label)).toEqual(['100s', '10s', '1s']);
    expect(leftToRight.map((r) => r.column)).toEqual([2, 1, 0]);
  });

  it('puts the beam dot on the ones rod', () => {
    const ones = g.lines.find((r) => r.column === 0) as { x: number };
    expect(g.beamDot.x).toBe(ones.x);
    expect(g.beamDot.y).toBeCloseTo(g.beam.y + g.beam.h / 2, 9);
    expect(g.beamDot.r).toBe(4);
  });

  it('uses the column number when a label is empty', () => {
    const b: BoardState = { columns: [{ upper: 0, lower: 0, value: 0, label: '' }], inUse: 1, selected: null, highlight: null };
    expect(lookGeometry(REF, b).lines[0]?.label).toBe('0');
  });

  it('keeps rods inside the board and bead centres on their rod', () => {
    for (const r of g.lines) {
      expect(r.x).toBeGreaterThan(g.inner.x);
      expect(r.x).toBeLessThan(g.inner.x + g.inner.w);
    }
    for (const b of g.counters) expect(b.rect.x + b.rect.w / 2).toBeCloseTo((g.lines.find((r) => r.column === b.column) as { x: number }).x, 9);
  });
});

describe('isActive', () => {
  it('follows the counter model for all 10 x 5 column states', () => {
    for (const upper of [0, 1] as const) {
      for (const lower of [0, 1, 2, 3, 4] as const) {
        expect(isActive({ upper, lower }, 'upper', 1)).toBe(upper === 1);
        for (let k = 1; k <= 4; k++) expect(isActive({ upper, lower }, 'lower', k)).toBe(k <= lower);
      }
    }
  });
});

describe('touch and drawing share one coordinate system (screens-look 2.4, 2.31)', () => {
  it('maps the centre of every drawn counter to that same counter through the counter model', async () => {
    const { counterAt } = await import('./layout');
    const { pointToBoard } = await import('./look');
    fc.assert(
      fc.property(boardArb(1, 8), frameArb, (board, frame) => {
        const g = lookGeometry(frame, board);
        for (const b of g.counters) {
          const p = pointToBoard(g, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
          expect(counterAt(board.columns, p.x, p.y), `column ${b.column} ${b.counter} ${b.index}`).toEqual({ column: b.column, counter: b.counter, index: b.index });
        }
      }),
    );
  });

  it('makes the touch slot of a counter at least as tall as the drawn counter', async () => {
    const { BOARD_COUNTER_H } = await import('../constants');
    const g = lookGeometry(REF, three([{ upper: 0, lower: 0 }]));
    expect(BOARD_COUNTER_H * g.inner.h).toBeGreaterThanOrEqual(40);
  });
});

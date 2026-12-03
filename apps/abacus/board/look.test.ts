import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOOK_BEAD_H_PX, LOOK_BEAD_W_PX } from './constants';
import { lookLayout } from '../work/lookLayout';
import type { Rect } from '../../../skeleton/index';

/** True when the interiors overlap (the Skeleton's own rule for rectangles). */
const intersects = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
import { boardArb } from '../../../tests/fixtures/boardArb';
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
    expect(g.beam.h).toBe(16); // thick: a little more than the frame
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
    const { BOARD_COUNTER_H } = await import('./constants');
    const g = lookGeometry(REF, three([{ upper: 0, lower: 0 }]));
    expect(BOARD_COUNTER_H * g.inner.h).toBeGreaterThanOrEqual(40);
  });
});

describe('review fixes: spacing, spare columns, beam, dot (screens-look 2.3, 2.4)', () => {
  const g = lookGeometry(REF, three([{ upper: 0, lower: 0 }, { upper: 0, lower: 0 }, { upper: 0, lower: 0 }]));
  const all = [...g.idleLines, ...g.lines];

  it('spaces columns a counter plus 10 px apart, so neighbouring counters leave a 10 px gap', () => {
    const xs = all.map((l) => l.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect((xs[i] as number) - (xs[i - 1] as number)).toBeCloseTo(74, 6);
    const first = g.counters.find((c) => c.column === 0) as { rect: Rect };
    const second = g.counters.find((c) => c.column === 1) as { rect: Rect };
    expect(first.rect.x - (second.rect.x + second.rect.w)).toBeCloseTo(10, 6);
  });

  it('fills the frame with columns, so there is no wide empty field: less than one spare column of room is left', () => {
    const room = g.inner.w - all.length * 74;
    expect(room).toBeGreaterThanOrEqual(-1e-6);
    expect(room).toBeLessThan(74);
    expect(g.idleLines.length).toBeGreaterThan(0);
    // The board's own columns sit together in the middle, with spare columns on both sides (at most one more on the left), the ones column rightmost of them.
    const own = g.lines.map((l) => l.x).sort((a, b) => a - b);
    const leftSpare = g.idleLines.filter((l) => l.x < (own[0] as number)).length;
    const rightSpare = g.idleLines.filter((l) => l.x > (own[own.length - 1] as number)).length;
    expect(leftSpare + rightSpare).toBe(g.idleLines.length);
    expect(leftSpare - rightSpare).toBeGreaterThanOrEqual(0);
    expect(leftSpare - rightSpare).toBeLessThanOrEqual(1);
    expect(g.lines.find((l) => l.column === 0)?.x).toBe(own[own.length - 1]);
  });

  it('draws spare columns at rest and gives them no label', () => {
    for (const c of g.idleCounters) expect(c.active).toBe(false);
    for (const l of g.idleLines) expect(l.label).toBe('');
    expect(g.idleCounters.length).toBe(g.idleLines.length * 5);
  });

  it('puts the labels group over the board\'s own columns only', () => {
    expect(g.group.w).toBeCloseTo(3 * 74, 6);
    const own = g.lines.map((l) => l.x);
    expect(Math.min(...own)).toBeCloseTo(g.group.x + 37, 6);
    expect(Math.max(...own)).toBeCloseTo(g.group.x + g.group.w - 37, 6);
  });

  it('keeps every counter, spare ones too, inside the board and clear of the beam', () => {
    fc.assert(
      fc.property(frameArb, boardArb(1, 8), (frame, board) => {
        const geo = lookGeometry(frame, board);
        for (const b of [...geo.counters, ...geo.idleCounters]) {
          expect(intersects(b.rect, geo.beam)).toBe(false);
          expect(b.rect.x).toBeGreaterThanOrEqual(geo.inner.x - 1e-6);
          expect(b.rect.x + b.rect.w).toBeLessThanOrEqual(geo.inner.x + geo.inner.w + 1e-6);
        }
        // Columns never overlap each other.
        const xs = [...geo.idleLines, ...geo.lines].map((l) => l.x).sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect((xs[i] as number) - (xs[i - 1] as number)).toBeGreaterThan(0);
      }),
    );
  });

  it('has a 16 px beam (scaled) and a dark dot of 8 px on the beam at the ones column', () => {
    expect(g.beam.h).toBe(16);
    expect(g.beamDot.r * 2).toBe(8);
    expect(g.beamDot.y).toBeCloseTo(g.beam.y + g.beam.h / 2, 9);
    expect(g.beamDot.x).toBe(g.lines.find((l) => l.column === 0)?.x);
  });
});

describe('short names and spare columns (review of the abacus screen)', () => {
  const col = (label: string, short?: string) => ({ upper: 0 as const, lower: 0 as const, value: 0, label, ...(short !== undefined ? { short } : {}) });

  it('writes the short name under a column when it has one, and the label otherwise', () => {
    const b: BoardState = { columns: [col('Rod 0: ones', '1s'), col('Rod 1: tens', '10s'), col('Third')], inUse: 1, selected: null, highlight: null };
    const g = lookGeometry(REF, b);
    expect([...g.lines].sort((a, c) => a.x - c.x).map((l) => l.label)).toEqual(['Third', '10s', '1s']);
  });

  it('never maps a point on a spare column to a counter, so spare columns cannot be touched', async () => {
    const { counterAt } = await import('./layout');
    const { pointToBoard } = await import('./look');
    fc.assert(
      fc.property(boardArb(1, 4), (board) => {
        const g = lookGeometry(REF, board);
        for (const c of g.idleCounters) {
          const p = pointToBoard(g, c.rect.x + c.rect.w / 2, c.rect.y + c.rect.h / 2);
          expect(counterAt(board.columns, p.x, p.y)).toBeNull();
        }
      }),
    );
  });
});

describe('counters on one column touch or leave 2 px, never overlap (screens-look review, every state 0..999)', () => {
  // The two screens Felina looks at: the brief's 1280x720 and her browser at 1485x812.
  const sizes = [
    [1280, 720],
    [1485, 812],
  ] as const;
  const boardOfValue = (v: number): BoardState => ({
    columns: [0, 1, 2].map((c) => {
      const d = Math.floor(v / 10 ** c) % 10;
      return { upper: (d >= 5 ? 1 : 0) as 0 | 1, lower: (d % 5) as 0 | 1 | 2 | 3 | 4, value: d, label: ['1s', '10s', '100s'][c] as string };
    }),
    inUse: 3,
    selected: null,
    highlight: null,
  });

  for (const [vw, vh] of sizes) {
    it(`at ${vw}x${vh}`, () => {
      const frame = lookLayout(vw, vh).frame;
      for (let v = 0; v <= 999; v++) {
        const g = lookGeometry(frame, boardOfValue(v));
        const stack = 2 * g.scale;
        for (const column of [0, 1, 2]) {
          const own = g.counters.filter((c) => c.column === column).sort((a, b) => a.rect.y - b.rect.y);
          // A counter at the beam keeps exactly the 6 px gap (scaled) to the beam bar, above it or below it (Felina's review).
          for (const c of own.filter((k) => k.active)) {
            const space = c.counter === 'upper' ? g.beam.y - (c.rect.y + c.rect.h) : c.rect.y - (g.beam.y + g.beam.h);
            if (c.counter === 'upper' || c.index === 1) expect(space, `value ${v} column ${column} ${c.counter}`).toBeCloseTo(6 * g.scale, 9);
            else expect(space).toBeGreaterThan(6 * g.scale);
          }
          expect(own).toHaveLength(5);
          for (let i = 1; i < own.length; i++) {
            const a = own[i - 1] as (typeof own)[number];
            const b = own[i] as (typeof own)[number];
            const space = b.rect.y - (a.rect.y + a.rect.h);
            expect(space, `value ${v} column ${column} counters ${i - 1}/${i}`).toBeGreaterThanOrEqual(-1e-9); // never overlap
            // Two lower counters in the same group (both at the beam or both at rest) sit exactly 2 px (scaled) apart.
            if (a.counter === 'lower' && b.counter === 'lower' && a.active === b.active) expect(space).toBeCloseTo(stack, 9);
          }
        }
      }
    });
  }
});

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fakeCanvas } from '../../../tests/fixtures/fakeCanvas';
import { boardArb } from '../../../tests/fixtures/boardArb';
import { LOOK_BEAD_BEAM_GAP_PX, LOOK_GLOW_BLUR_PX, LOOK_OFF_ALPHA, LOOK_REF_FRAME_H_PX } from './constants';
import { parseTokens } from '../../../tests/fixtures/contrast';
import { DEFAULT_LOOK_COLORS, drawBoard, paintBoard, readLookColors } from './draw';
import { lookGeometry } from './look';
import { restShade, toHex, parseHex, type Rgb } from './shade';
import type { BoardState } from './types';

const tokens = parseTokens(readFileSync(new URL('../../../skeleton/ui/tokens.css', import.meta.url), 'utf8'));
const FRAME = { x: 0, y: 0, w: 768, h: LOOK_REF_FRAME_H_PX };
/** A frame just wide enough for two columns, so there are no spare columns. */
const NARROW = { x: 0, y: 0, w: 180, h: LOOK_REF_FRAME_H_PX };
const AMBER = toHex(parseHex(DEFAULT_LOOK_COLORS.amber) as Rgb);
const REST_AMBER = toHex(restShade(parseHex(DEFAULT_LOOK_COLORS.amber) as Rgb));

/** The lozenge fills (six points), grouped by column in the order the learner sees them, then top to bottom. */
function lozenges(f: ReturnType<typeof fakeCanvas>): { col: number; fill: (typeof f.fills)[number] }[] {
  const six = f.fills.filter((x) => x.points.length === 6 && x.stops !== null);
  const rows = six.map((fill) => ({ cx: (Math.min(...fill.points.map((p) => p.x)) + Math.max(...fill.points.map((p) => p.x))) / 2, top: Math.min(...fill.points.map((p) => p.y)), fill }));
  const xs = [...new Set(rows.map((r) => Math.round(r.cx)))].sort((a, b) => a - b);
  return rows.sort((a, b) => a.cx - b.cx || a.top - b.top).map((r) => ({ col: xs.indexOf(Math.round(r.cx)), fill: r.fill }));
}

describe('drawBoard (screens-look P9)', () => {
  it('draws a counter bright with a glow exactly when it touches the beam, and dim without a glow otherwise', () => {
    fc.assert(
      fc.property(boardArb(1, 5), (board) => {
        const f = fakeCanvas();
        paintBoard(f.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS });
        const g = lookGeometry(FRAME, board);
        const all = lozenges(f);
        const n = board.columns.length;
        expect(all.length).toBe((g.counters.length + g.idleCounters.length));
        // The board's own columns are the ones whose x is an own column line; the rest are spare, at rest and dim.
        const ownXs = new Set(g.lines.map((l) => Math.round(l.x)));
        const centre = (d: (typeof all)[number]): number => Math.round((Math.min(...d.fill.points.map((p) => p.x)) + Math.max(...d.fill.points.map((p) => p.x))) / 2);
        const idle = all.filter((d) => !ownXs.has(centre(d)));
        const drawn = all.filter((d) => ownXs.has(centre(d)));
        expect(drawn).toHaveLength(n * 5);
        for (const d of idle) {
          expect(d.fill.shadowBlur).toBe(0);
          expect(d.fill.stops?.[0]).toBe(REST_AMBER);
          expect(d.fill.alpha).toBe(LOOK_OFF_ALPHA);
        }
        // The counter model, written out here: left to right the columns are n-1 .. 0; top to bottom the counters are the upper one, then lower 1 to 4.
        drawn.forEach((d, i) => {
          const colIndex = n - 1 - Math.floor(i / 5);
          const k = i % 5; // 0 = upper, 1..4 = lower
          const c = board.columns[colIndex] as { upper: number; lower: number };
          const touching = k === 0 ? c.upper === 1 : k <= c.lower;
          const inUse = colIndex < board.inUse;
          expect(d.fill.shadowBlur > 0, `col ${colIndex} counter ${k}`).toBe(touching);
          expect(d.fill.stops?.[0]).toBe(touching ? AMBER : REST_AMBER);
          // Every column of the board looks usable, in use for this item or not; only the spare columns are dimmer.
          expect(d.fill.alpha, `in use ${inUse}`).toBe(1);
        });
      }),
    );
  });

  it('keeps every glow at or under 12 px and mints the glow on a correct answer', () => {
    fc.assert(
      fc.property(boardArb(1, 4), fc.boolean(), (board, celebrate) => {
        const f = fakeCanvas();
        paintBoard(f.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS, celebrate });
        expect(f.maxBlur()).toBeLessThanOrEqual(12);
        for (const d of lozenges(f)) if (d.fill.shadowBlur > 0) {
          expect(d.fill.shadowBlur).toBe(LOOK_GLOW_BLUR_PX);
          expect(d.fill.shadowColor).toBe(celebrate ? DEFAULT_LOOK_COLORS.mint : DEFAULT_LOOK_COLORS.amber);
        }
      }),
    );
  });

  it('draws nothing in invisible mode, and only outlines (no gradient fills) in outline mode', () => {
    const board: BoardState = { columns: [{ upper: 1, lower: 2, value: 7, label: '1s' }], inUse: 1, selected: null, highlight: null };
    const none = fakeCanvas();
    paintBoard(none.ctx, FRAME, board, { mode: 'invisible', colors: DEFAULT_LOOK_COLORS });
    expect(none.fills).toHaveLength(0);
    const out = fakeCanvas();
    paintBoard(out.ctx, FRAME, board, { mode: 'outline', colors: DEFAULT_LOOK_COLORS });
    expect(lozenges(out)).toHaveLength(0);
  });

  it('marks a mistake column with an outline in the danger colour, a dotted dash, and the label text', () => {
    const board: BoardState = { columns: [{ upper: 0, lower: 0, value: 0, label: '1s' }, { upper: 0, lower: 0, value: 0, label: '10s' }], inUse: 2, selected: null, highlight: null };
    const f = fakeCanvas();
    paintBoard(f.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS, mistakeColumn: 1, mistakeLabel: 'Check here' });
    expect(f.strokes.some((s) => s.strokeStyle === DEFAULT_LOOK_COLORS.danger && s.dash.length > 0)).toBe(true);
    expect(f.texts.map((t) => t.text)).toEqual(['Check here']);
    const none = fakeCanvas();
    paintBoard(none.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS, mistakeColumn: null, mistakeLabel: 'Check here' });
    expect(none.texts).toHaveLength(0);
    expect(none.strokes.some((s) => s.strokeStyle === DEFAULT_LOOK_COLORS.danger)).toBe(false);
  });

  it('draws the frame with the wood gradient, the beam bone-white, and shakes only the named column', () => {
    const board: BoardState = { columns: [{ upper: 0, lower: 1, value: 1, label: '1s' }, { upper: 0, lower: 1, value: 10, label: '10s' }], inUse: 2, selected: null, highlight: null };
    const still = fakeCanvas();
    paintBoard(still.ctx, NARROW, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS });
    expect(still.fills[0]?.stops).toEqual([DEFAULT_LOOK_COLORS.woodLight, DEFAULT_LOOK_COLORS.woodDark]);
    const shaken = fakeCanvas();
    paintBoard(shaken.ctx, NARROW, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS, shakeColumn: 0, shakeDx: 9 });
    const a = lozenges(still);
    const b = lozenges(shaken);
    const minX = (d: (typeof a)[number]): number => Math.min(...d.fill.points.map((p) => p.x));
    a.forEach((d, i) => {
      const moved = minX(b[i] as (typeof a)[number]) - minX(d);
      // Left to right: column 1 is first (index 0..4), column 0 second (5..9).
      expect(moved).toBeCloseTo(i >= 5 ? 9 : 0, 6);
    });
  });
});

describe('drawBoard, the frame, the beam and the dot (review of the first drawing)', () => {
  const board: BoardState = { columns: [{ upper: 0, lower: 1, value: 1, label: '1s' }, { upper: 0, lower: 0, value: 0, label: '10s' }, { upper: 0, lower: 0, value: 0, label: '100s' }], inUse: 3, selected: null, highlight: null };
  const f = fakeCanvas();
  const g = paintBoard(f.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS });

  it('gives the frame a warm gradient from light at the top left to dark at the bottom right', () => {
    const wood = f.gradients[0];
    expect(wood?.stops).toEqual([DEFAULT_LOOK_COLORS.woodLight, DEFAULT_LOOK_COLORS.woodDark]);
    expect((wood?.x1 ?? 0) > (wood?.x0 ?? 0) && (wood?.y1 ?? 0) > (wood?.y0 ?? 0)).toBe(true);
  });

  it('shades the beam from bone-white at the top to a darker bone at the bottom, as a bevel', () => {
    const beam = f.gradients.find((x) => x.y0 === g.beam.y && x.x0 === 0 && x.x1 === 0);
    expect(beam?.stops[0]).toBe(DEFAULT_LOOK_COLORS.bone);
    expect(beam?.stops[1]).not.toBe(beam?.stops[0]);
    expect(beam?.y1).toBe(g.beam.y + g.beam.h);
  });

  it('draws the dot dark, on the beam, at the ones column', () => {
    const dot = f.fills.find((x) => x.fillStyle === DEFAULT_LOOK_COLORS.boardDark && x.points.length === 1 && Math.abs((x.points[0]?.x ?? 0) - g.beamDot.x) < 1e-9);
    expect(dot).toBeDefined();
    expect(dot?.points[0]?.y).toBeCloseTo(g.beamDot.y, 9);
  });

  it('draws spare columns as brass lines too', () => {
    const lines = f.strokes.filter((x) => x.strokeStyle === DEFAULT_LOOK_COLORS.brass);
    expect(lines).toHaveLength(g.idleLines.length + g.lines.length);
  });
});

describe('look colours', () => {
  it('match tokens.css, so the fallback and the stylesheet agree', () => {
    const d = DEFAULT_LOOK_COLORS;
    expect(d.woodLight).toBe(tokens.get('--bones-wood-light'));
    expect(d.woodDark).toBe(tokens.get('--bones-wood-dark'));
    expect(d.boardDark).toBe(tokens.get('--bones-board-dark'));
    expect(d.brass).toBe(tokens.get('--bones-brass'));
    expect(d.bone).toBe(tokens.get('--bones-bone'));
    expect(d.amber).toBe(tokens.get('--bones-accent-warm'));
    expect(d.pumpkin).toBe(tokens.get('--bones-pumpkin'));
    expect(d.highlight).toBe(tokens.get('--bones-counter-hi'));
    expect(d.mint).toBe(tokens.get('--bones-accent'));
    expect(d.danger).toBe(tokens.get('--bones-danger'));
    expect(d.focus).toBe(tokens.get('--bones-focus-color'));
  });

  it('are read from custom properties, with the default when one is missing', () => {
    const c = readLookColors({ getPropertyValue: (n) => (n === '--bones-brass' ? ' #123456 ' : '') });
    expect(c.brass).toBe('#123456');
    expect(c.amber).toBe(DEFAULT_LOOK_COLORS.amber);
  });
});

describe('drawBoard is total', () => {
  it('still draws with a context that gives no gradient (a minimal or stubbed context)', () => {
    const f = fakeCanvas();
    const bare = Object.assign(Object.create(f.ctx), { createLinearGradient: () => undefined });
    const board: BoardState = { columns: [{ upper: 1, lower: 1, value: 1, label: '1s' }], inUse: 1, selected: null, highlight: null };
    expect(() => paintBoard(bare, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS })).not.toThrow();
  });

  it('draws an empty board (frame only) and any frame size without throwing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 50, max: 1500 }), fc.integer({ min: 50, max: 1000 }), (w, h) => {
        const f = fakeCanvas();
        expect(() => drawBoard(f.ctx, paintBoard(fakeCanvas().ctx, { x: 0, y: 0, w, h }, { columns: [], inUse: 0, selected: null, highlight: null }, { mode: 'visible', colors: DEFAULT_LOOK_COLORS }), { columns: [], inUse: 0, selected: null, highlight: null }, { mode: 'visible', colors: DEFAULT_LOOK_COLORS })).not.toThrow();
        expect(f.fills.length).toBeGreaterThan(0);
      }),
    );
  });
});

describe('spare columns are clearly dimmer than the board (review of the abacus screen)', () => {
  it('draws every board column at full strength, whatever inUse says, and every spare column at LOOK_OFF_ALPHA', () => {
    const board: BoardState = { columns: [{ upper: 0, lower: 0, value: 0, label: '1s' }, { upper: 0, lower: 0, value: 0, label: '10s' }, { upper: 0, lower: 0, value: 0, label: '100s' }], inUse: 1, selected: null, highlight: null };
    const f = fakeCanvas();
    const g = paintBoard(f.ctx, FRAME, board, { mode: 'visible', colors: DEFAULT_LOOK_COLORS });
    const all = lozenges(f);
    expect(g.idleLines.length).toBeGreaterThan(0);
    const ownXs = new Set(g.lines.map((l) => Math.round(l.x)));
    const centre = (d: (typeof all)[number]): number => Math.round((Math.min(...d.fill.points.map((p) => p.x)) + Math.max(...d.fill.points.map((p) => p.x))) / 2);
    const own = all.filter((d) => ownXs.has(centre(d)));
    const spare = all.filter((d) => !ownXs.has(centre(d)));
    expect(own).toHaveLength(15);
    expect(spare).toHaveLength(g.idleLines.length * 5);
    for (const d of own) expect(d.fill.alpha).toBe(1);
    for (const d of spare) expect(d.fill.alpha).toBe(LOOK_OFF_ALPHA);
    // One outline around the board's own columns.
    expect(f.strokes.filter((x) => x.strokeStyle === DEFAULT_LOOK_COLORS.bone)).toHaveLength(1);
    expect(LOOK_OFF_ALPHA).toBeLessThan(0.6); // clearly dimmer
  });
});

describe('(c) a counter at the beam never looks as if it touched it (Felina\'s review)', () => {
  it('the glow is smaller than the beam gap', () => {
    expect(LOOK_GLOW_BLUR_PX).toBeLessThan(LOOK_BEAD_BEAM_GAP_PX);
  });
});

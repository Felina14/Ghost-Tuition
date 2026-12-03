// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOARD_BEAM_Y } from './constants';
import { counterPositions, counterShift } from './layout';
import { BOARD_MISTAKE_FLAG, boardName, mistakeColumnFor, renderBoard } from './render';
import type { BoardMode, BoardState } from './types';

const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(import.meta.dirname, '../work/board.css'), 'utf8'));
const boardCss = (): string => {
  const a = css.indexOf('.bones-board {');
  const b = css.indexOf('.bones-board.bones-board--look {');
  return css.slice(a, b);
};

const board = (over: Partial<BoardState> = {}): BoardState => ({
  columns: [
    { upper: 0, lower: 3, value: 3, label: 'Column 0, first' },
    { upper: 1, lower: 1, value: 6, label: 'Column 1, second' },
    { upper: 0, lower: 0, value: 0, label: 'Column 2, third' },
  ],
  inUse: 2,
  selected: null,
  highlight: null,
  ...over,
});
const make = (b: BoardState, mode: BoardMode, liveText = 'Column 0: 3. Column 1: 6. Total 63.') => {
  const view = renderBoard(document);
  document.body.append(view.element);
  view.update({ board: b, mode, liveText });
  return view;
};
const rects = (el: Element): SVGRectElement[] => [...el.querySelectorAll<SVGRectElement>('rect.bones-board-counter')];
const labels = (el: Element): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('.bones-board-label')];

describe('counter board drawing (Req 6.2, 13.2, 17.4, 18.4, 18.6, 18.7)', () => {
  it('draws one counter per place, at the layout positions, with the beam and a rail per column', () => {
    const v = make(board(), 'visible');
    const b = board();
    const want = counterPositions(b.columns);
    expect(rects(v.element)).toHaveLength(want.length);
    rects(v.element).forEach((r, i) => {
      const p = want[i]!;
      const cx = Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2;
      const cy = Number(r.getAttribute('y')) + Number(r.getAttribute('height')) / 2;
      expect(Math.abs(cx - p.x)).toBeLessThan(1e-9);
      // The counters at the beam are drawn a `BOARD_BEAM_GAP` clear of it (counterShift); every other counter is drawn at its position.
      expect(Math.abs(cy - (p.y + counterShift(b.columns[p.column]!, p.counter, p.index)))).toBeLessThan(1e-9);
    });
    expect(v.element.querySelectorAll('line.bones-board-rail')).toHaveLength(3);
    expect(Number(v.element.querySelector('line.bones-board-beam')?.getAttribute('y1'))).toBe(BOARD_BEAM_Y);
    v.destroy();
  });

  it('puts the same coordinates in the picture whatever the page direction says (the layout has no mirror)', () => {
    const xs = (dir: string): string[] => {
      document.documentElement.dir = dir;
      const v = make(board(), 'visible');
      const out = rects(v.element).map((r) => r.getAttribute('x') as string);
      v.destroy();
      return out;
    };
    expect(xs('rtl')).toEqual(xs('ltr'));
    document.documentElement.dir = '';
  });

  it('writes every column label as text, rightmost first on the board, and the numbers only in faded and outline modes', () => {
    for (const [mode, numbers] of [['visible', false], ['faded', true], ['outline', true]] as const) {
      const v = make(board(), mode);
      const items = labels(v.element);
      expect(items.map((l) => l.querySelector('.bones-board-name')?.textContent)).toEqual(['Column 0, first', 'Column 1, second', 'Column 2, third']);
      // Column 0 is the rightmost: its list item sorts last in the row.
      expect(items.map((l) => Number(l.style.order))).toEqual([2, 1, 0]);
      expect(items.map((l) => l.querySelector('.bones-board-value')?.textContent ?? null)).toEqual(numbers ? ['3', '6', '0'] : [null, null, null]);
      v.destroy();
    }
  });

  it('draws the faded mode at half strength, the outline mode as outlines, and the invisible mode as nothing', () => {
    const faded = make(board(), 'faded');
    expect(faded.element.className).toContain('bones-board--faded');
    expect(boardCss()).toMatch(/\.bones-board--faded \.bones-board-shapes\s*\{[^}]*opacity:\s*0\.5/);
    const outline = make(board(), 'outline');
    expect(outline.element.className).toContain('bones-board--outline');
    expect(boardCss()).toMatch(/\.bones-board--outline \.bones-board-counter\s*\{[^}]*fill:\s*none/);
    const invisible = make(board(), 'invisible');
    expect(invisible.element.className).toContain('bones-board--invisible');
    expect(invisible.element.querySelector('svg')?.childElementCount).toBe(0);
    expect(invisible.element.querySelectorAll('.bones-board-label')).toHaveLength(0);
    expect(boardCss()).toMatch(/\.bones-board--invisible \.bones-board-svg[^{]*\{[^}]*display:\s*none/);
    for (const v of [faded, outline, invisible]) v.destroy();
  });

  it('marks the selected column with an outline AND the text "Selected", and the highlighted one with a different outline and "Just moved"', () => {
    const v = make(board({ selected: 1, highlight: 0 }), 'visible');
    expect(v.element.querySelectorAll('rect.bones-board-selected')).toHaveLength(1);
    expect(v.element.querySelector('rect.bones-board-selected')?.getAttribute('data-column')).toBe('1');
    expect(v.element.querySelector('rect.bones-board-highlight')?.getAttribute('data-column')).toBe('0');
    const flags = labels(v.element).map((l) => l.querySelector('.bones-board-flag')?.textContent ?? '');
    expect(flags).toEqual(['Just moved', 'Selected', 'off']);
    // The two outlines are told apart by their dashes, not by colour alone.
    expect(boardCss()).toMatch(/\.bones-board-selected\s*\{[^}]*stroke-dasharray:\s*10 5/);
    expect(boardCss()).toMatch(/\.bones-board-highlight\s*\{[^}]*stroke-dasharray:\s*2 6/);
    v.destroy();
  });

  it('does not say "Just moved" for a column that is also selected, and says "off" for columns not in use', () => {
    const v = make(board({ selected: 0, highlight: 0, inUse: 1 }), 'visible');
    expect(labels(v.element).map((l) => l.querySelector('.bones-board-flag')?.textContent)).toEqual(['Selected', 'off', 'off']);
    expect(v.element.querySelectorAll('.bones-board-column--off')).toHaveLength(2);
    v.destroy();
  });

  it('gives the drawing a name made of the live text and the selected column', () => {
    const v = make(board({ selected: 1 }), 'visible', 'Total 63.');
    const svg = v.element.querySelector('svg') as SVGElement;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Total 63. Selected: Column 1, second.');
    expect(boardName(board(), 'Total 0.')).toBe('Total 0.');
    expect(boardName(board({ selected: 2 }), '')).toBe('Selected: Column 2, third.');
    // The label list repeats the same words, so it is hidden from assistive technology to avoid reading them twice.
    expect(v.element.querySelector('.bones-board-labels')?.getAttribute('aria-hidden')).toBe('true');
    v.destroy();
  });

  it('exposes a square stack for the touch surface and puts nothing in it but the drawing', () => {
    const v = make(board(), 'visible');
    expect(v.stack.classList.contains('bones-board-stack')).toBe(true);
    expect([...v.stack.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg']);
    expect(boardCss()).toMatch(/\.bones-board-stack\s*\{[^}]*aspect-ratio:\s*1 \/ 1/);
    expect(boardCss()).toMatch(/\.bones-board-stack > \.bones-touch-canvas\s*\{[^}]*position:\s*absolute/);
    v.destroy();
  });

  it('draws counters at given frames, and back at their own positions when the frames are cleared', () => {
    const v = make(board(), 'visible');
    const before = rects(v.element).map((r) => r.getAttribute('y'));
    const moved = counterPositions(board().columns).map((p) => ({ ...p, y: p.y + 0.01 }));
    v.drawFrames(moved);
    expect(rects(v.element).map((r) => r.getAttribute('y'))).not.toEqual(before);
    v.drawFrames(null);
    expect(rects(v.element).map((r) => r.getAttribute('y'))).toEqual(before);
    v.setCaption('Push one counter up');
    expect(v.element.querySelector('figcaption')?.textContent).toBe('Push one counter up');
    v.destroy();
    expect(document.body.contains(v.element)).toBe(false);
  });

  it('redraws from scratch on every update, so a later board never keeps an earlier one\'s shapes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 6 }), (a, b) => {
        const mk = (n: number): BoardState => ({ columns: Array.from({ length: n }, (_, i) => ({ upper: 0 as const, lower: 0 as const, value: i, label: `L${i}` })), inUse: n, selected: null, highlight: null });
        const v = renderBoard(document);
        v.update({ board: mk(a), mode: 'visible', liveText: '' });
        v.update({ board: mk(b), mode: 'visible', liveText: '' });
        expect(rects(v.element)).toHaveLength(b * 5);
        expect(labels(v.element)).toHaveLength(b);
      }),
    );
  });

  it('uses only shared tokens in the CSS it adds, no colour literal, no danger colour, no animation', () => {
    const c = boardCss();
    expect(c.length).toBeGreaterThan(500);
    expect(c).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(c).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/);
    // The danger colour is only for a column a mistake names (an outline and a "Check here" label), never for anything else on the board, so a pause or an
    // uncertain result can never look like a mistake (app-abacus Req 4.6). Every rule that uses it must be one of the two mistake rules.
    const rules = [...c.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((r) => ({ selector: (r[1] ?? '').trim(), body: r[2] ?? '' }));
    const danger = rules.filter((r) => /--bones-danger|--bones-label-mistake/.test(r.body)).map((r) => r.selector);
    expect(danger).toEqual(['.bones-board-mistake', '.bones-board-flag--mistake']);
    expect(c).not.toMatch(/font-family:\s*(?!\s|var\()/);
    expect(c).not.toMatch(/\b(?:animation|@keyframes|transition)\b/);
    const tokens = new Set([...strip(readFileSync(join(import.meta.dirname, '../../../skeleton/ui/tokens.css'), 'utf8')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    for (const m of c.matchAll(/var\((--[\w-]+)\)/g)) expect(tokens.has(m[1]), m[1]).toBe(true);
  });

  it('draws nothing that moves by itself: the shapes are static under Reduced_Motion because only the move player changes them', () => {
    const src = readFileSync(join(import.meta.dirname, 'render.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/setInterval|setTimeout|requestAnimationFrame|animate\(/);
  });
});

describe('the column a mistake names', () => {
  const draw = (mistakeColumn: number | null | undefined, mode: BoardMode = 'visible') => {
    const v = renderBoard(document);
    document.body.append(v.element);
    v.update({ board: board(), mode, liveText: 'Total 63.', ...(mistakeColumn !== undefined ? { mistakeColumn } : {}) });
    const outline = v.element.querySelectorAll('rect.bones-board-mistake');
    const flags = [...v.element.querySelectorAll('.bones-board-flag--mistake')].map((e) => e.textContent);
    const name = v.element.querySelector('svg')?.getAttribute('aria-label') ?? '';
    v.destroy();
    return { outline, flags, name };
  };

  it('gets an outline with its own dash and a text label, and is named in the accessible name', () => {
    const d = draw(1);
    expect(d.outline).toHaveLength(1);
    expect(d.outline[0]?.getAttribute('data-column')).toBe('1');
    expect(d.flags).toEqual([BOARD_MISTAKE_FLAG]);
    expect(d.name).toBe(`Total 63. ${BOARD_MISTAKE_FLAG}: Column 1, second.`);
  });

  it('draws no outline and no label without a mistake column, or for one that is not on the board', () => {
    for (const c of [undefined, null, -1, 3, 99]) {
      const d = draw(c);
      expect(d.outline, String(c)).toHaveLength(0);
      expect(d.flags, String(c)).toEqual([]);
      expect(d.name).toBe('Total 63.');
    }
  });

  it('finds the column whose label is exactly the mistake body part, and no other', () => {
    expect(mistakeColumnFor(board(), 'Column 2, third')).toBe(2);
    expect(mistakeColumnFor(board(), 'column 2, third')).toBeNull();
    expect(mistakeColumnFor(board(), 'rods')).toBeNull();
    expect(mistakeColumnFor(board(), null)).toBeNull();
    fc.assert(
      fc.property(fc.string(), (part) => {
        const at = mistakeColumnFor(board(), part);
        if (at !== null) expect(board().columns[at]?.label).toBe(part);
      }),
    );
  });

  it('keeps the old accessible name when there is no mistake', () => {
    expect(boardName(board(), 'Total 0.')).toBe('Total 0.');
    expect(boardName(board(), 'Total 0.', null)).toBe('Total 0.');
  });
});

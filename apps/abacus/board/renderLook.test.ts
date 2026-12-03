// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fakeCanvas } from '../../../tests/fixtures/fakeCanvas';
import { boardArb } from '../../../tests/fixtures/boardArb';
import { LOOK_DPR_MAX } from './constants';
import { DEFAULT_LOOK_COLORS } from './draw';
import { BOARD_MISTAKE_FLAG, renderBoard } from './render';
import type { BoardState } from './types';

const three: BoardState = {
  columns: [{ upper: 0, lower: 2, value: 2, label: '1s' }, { upper: 1, lower: 0, value: 50, label: '10s' }, { upper: 0, lower: 0, value: 0, label: '100s' }],
  inUse: 3, selected: null, highlight: null,
};
const make = (over: { fake?: ReturnType<typeof fakeCanvas> | null } = {}) => {
  const fake = over.fake === undefined ? fakeCanvas() : over.fake;
  const view = renderBoard(document, { look: true, colors: DEFAULT_LOOK_COLORS, getContext: () => fake?.ctx ?? null });
  document.body.append(view.element);
  return { view, fake };
};

describe('the look view of the board (screens-look 2.3, 2.20)', () => {
  it('is one canvas with an accessible name, and no SVG shapes', () => {
    const { view } = make();
    view.update({ board: three, mode: 'visible', liveText: 'Board shows 52.' });
    expect(view.canvas?.getAttribute('role')).toBe('img');
    expect(view.canvas?.getAttribute('aria-label')).toBe('Board shows 52.');
    expect(view.element.querySelector('svg')).toBeNull();
    expect(view.element.querySelector('rect.bones-board-counter')).toBeNull();
    expect(view.element.querySelector('.bones-board-stack--look')).not.toBeNull();
    expect(view.element.classList.contains('bones-board--look')).toBe(true); // the class the stylesheet needs; it must survive every redraw
    view.update({ board: three, mode: 'faded', liveText: '' });
    expect(view.element.classList.contains('bones-board--look')).toBe(true);
    view.destroy();
  });

  it('shows only the column names under the frame (100s, 10s, 1s, left to right) and no numbers', () => {
    const { view } = make();
    view.update({ board: three, mode: 'visible', liveText: '' });
    const lis = [...view.element.querySelectorAll<HTMLElement>('.bones-board-label')].sort((a, b) => Number(a.style.order) - Number(b.style.order));
    expect(lis.map((l) => l.textContent)).toEqual(['100s', '10s', '1s']);
    expect(view.element.querySelector('.bones-board-value')).toBeNull();
    view.destroy();
  });

  it('draws when it is sized, not before, and caps the device pixel ratio', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 1500 }), fc.integer({ min: 100, max: 900 }), fc.double({ min: 0.1, max: 6, noNaN: true }), (w, h, dpr) => {
        const { view, fake } = make();
        view.update({ board: three, mode: 'visible', liveText: '' });
        expect(fake?.fills).toHaveLength(0);
        view.resize(w, h, dpr);
        const k = Math.min(LOOK_DPR_MAX, Math.max(1, dpr));
        expect(view.canvas?.width).toBe(Math.max(1, Math.round(w * k)));
        expect(view.canvas?.height).toBe(Math.max(1, Math.round(h * k)));
        expect(view.canvas?.style.width).toBe(`${w}px`);
        expect(fake?.fills.length).toBeGreaterThan(0);
        view.destroy();
      }),
    );
  });

  it('redraws on every update with the new board', () => {
    fc.assert(
      fc.property(boardArb(1, 4), (board) => {
        const { view, fake } = make();
        view.resize(768, 504, 1);
        view.update({ board, mode: 'visible', liveText: '' });
        const n = fake?.fills.filter((f) => f.points.length === 6).length ?? 0;
        expect(n).toBeGreaterThanOrEqual(board.columns.length * 5);
        expect(n % 5).toBe(0);
        view.destroy();
      }),
    );
  });

  it('keeps the name and the text labels when there is no 2D context, and does not throw', () => {
    const { view } = make({ fake: null });
    expect(() => {
      view.resize(768, 504, 2);
      view.update({ board: three, mode: 'visible', liveText: 'Board shows 52.', mistakeColumn: 1 });
    }).not.toThrow();
    expect(view.canvas?.getAttribute('aria-label')).toContain('Board shows 52.');
    expect(view.canvas?.getAttribute('aria-label')).toContain(BOARD_MISTAKE_FLAG);
    expect(view.element.querySelectorAll('.bones-board-label')).toHaveLength(3);
    expect(view.element.querySelector('.bones-board-flag--mistake')?.textContent).toBe(BOARD_MISTAKE_FLAG);
    view.destroy();
  });

  it('draws nothing in invisible mode and still clears', () => {
    const { view, fake } = make();
    view.resize(768, 504, 1);
    view.update({ board: three, mode: 'invisible', liveText: '' });
    expect(fake?.fills).toHaveLength(0);
    expect(fake?.calls).toContain('clearRect');
    view.destroy();
  });

  it('leaves the plain view alone: no canvas, the SVG as before', () => {
    const view = renderBoard(document);
    view.update({ board: three, mode: 'visible', liveText: 'x' });
    expect(view.canvas).toBeNull();
    expect(view.element.querySelector('svg')).not.toBeNull();
    expect(() => view.resize(100, 100)).not.toThrow();
  });
});

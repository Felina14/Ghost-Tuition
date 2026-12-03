// @vitest-environment jsdom
// screens-look 6.3 (P23): which counter the bone hand points at, and the hand drawing. Pure parts, then the overlay element.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardArb } from '../../../tests/fixtures/boardArb';
import { LOOK_HAND_ALPHA } from '../board/constants';
import type { BoardState } from '../board/types';
import { createHandOverlay, drawHand, handTarget, towardBeam, type HandDraw2D } from './handOverlay';

const FRAME = { x: 0, y: 0, w: 768, h: 504 };
const one = (lower: 0 | 1 | 2 | 3 | 4, upper: 0 | 1 = 0, highlight: number | null = 0): BoardState => ({ columns: [{ upper, lower, value: lower + 5 * upper, label: 'c0' }], inUse: 1, selected: null, highlight });

describe('handTarget', () => {
  it('points at the counter nearest the beam that moves, toward or away from it', () => {
    expect(handTarget(FRAME, one(0), one(1))).toMatchObject({ column: 0, counter: 'lower', index: 1 });
    expect(handTarget(FRAME, one(0), one(3))).toMatchObject({ column: 0, counter: 'lower', index: 1 });
    expect(handTarget(FRAME, one(2), one(3))).toMatchObject({ column: 0, counter: 'lower', index: 3 });
    expect(handTarget(FRAME, one(0, 0), one(0, 1))).toMatchObject({ column: 0, counter: 'upper', index: 1 });
    expect(towardBeam(one(1), handTarget(FRAME, one(0), one(1)) as NonNullable<ReturnType<typeof handTarget>>)).toBe(true);
    expect(towardBeam(one(0), handTarget(FRAME, one(1), one(0)) as NonNullable<ReturnType<typeof handTarget>>)).toBe(false);
  });

  it('is null when nothing moves, for any board, and always names a counter that did move otherwise', () => {
    fc.assert(
      fc.property(boardArb(1, 3), boardArb(1, 3), (a, b) => {
        fc.pre(a.columns.length === b.columns.length);
        expect(handTarget(FRAME, a, a)).toBeNull();
        const t = handTarget(FRAME, a, b);
        const changed = a.columns.some((c, i) => c.upper !== b.columns[i]?.upper || c.lower !== b.columns[i]?.lower);
        expect(t !== null).toBe(changed);
        if (t) {
          expect(t.from.y).not.toBe(t.to.y);
          const ca = a.columns[t.column] as { upper: number; lower: number };
          const cb = b.columns[t.column] as { upper: number; lower: number };
          expect(t.counter === 'upper' ? ca.upper !== cb.upper : ca.lower !== cb.lower).toBe(true);
        }
      }),
    );
  });
});

function fakeHand(): { ctx: HandDraw2D; alphas: number[]; fills: number; strokes: number; cleared: number } {
  const rec = { alphas: [] as number[], fills: 0, strokes: 0, cleared: 0 };
  const ctx: HandDraw2D = {
    set globalAlpha(v: number) { rec.alphas.push(v); }, get globalAlpha() { return 1; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '',
    save: () => undefined, restore: () => undefined, clearRect: () => void rec.cleared++, setTransform: () => undefined,
    beginPath: () => undefined, moveTo: () => undefined, lineTo: () => undefined, ellipse: () => undefined,
    fill: () => void rec.fills++, stroke: () => void rec.strokes++,
  };
  return Object.assign(rec, { ctx });
}

describe('the bone hand', () => {
  it('is translucent: a palm and four fingers at LOOK_HAND_ALPHA', () => {
    const f = fakeHand();
    drawHand(f.ctx, 100, 100, 1, '#f4efe4', true);
    expect(f.alphas).toEqual([LOOK_HAND_ALPHA]);
    expect(LOOK_HAND_ALPHA).toBeLessThan(1);
    expect(f.strokes).toBe(4);
    expect(f.fills).toBe(1);
  });

  it('the overlay is decorative, never takes the pointer, and says which counter it points at', () => {
    const f = fakeHand();
    const o = createHandOverlay(document, { getContext: () => f.ctx, color: () => '#f4efe4' });
    expect(o.element.getAttribute('aria-hidden')).toBe('true');
    expect(o.element.style.pointerEvents).toBe('none');
    o.resize(768, 504, 1);
    const t = handTarget(FRAME, one(0), one(1));
    o.show(t, 0.5, false, true, 1);
    expect(o.element.dataset['target']).toBe('0:lower:1');
    o.show(null, 1, true, true, 1);
    expect(o.element.dataset['target']).toBe('');
    expect(f.cleared).toBe(2);
  });
});

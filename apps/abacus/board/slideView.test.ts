// @vitest-environment jsdom
// screens-look 6.1: the look view slides a moved counter in LOOK_BEAD_SLIDE_MS and shakes a wrong column once; under reduced motion it does neither.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fakeCanvas } from '../../../tests/fixtures/fakeCanvas';
import { LOOK_BEAD_SLIDE_MS, LOOK_SHAKE_MS } from './constants';
import { DEFAULT_LOOK_COLORS } from './draw';
import { renderBoard } from './render';
import type { BoardState } from './types';

const board = (lower: 0 | 1 | 2 | 3 | 4): BoardState => ({ columns: [{ upper: 0, lower, value: lower, label: 'c0' }], inUse: 1, selected: null, highlight: null });

function make(motion: boolean) {
  const fake = fakeCanvas();
  let t = 0;
  const queue: (() => void)[] = [];
  const view = renderBoard(document, {
    look: true, colors: DEFAULT_LOOK_COLORS, getContext: () => fake.ctx,
    frames: { request: (cb) => (queue.push(cb), queue.length), cancel: () => undefined },
    now: () => t, motionOk: () => motion,
  });
  document.body.append(view.element);
  view.resize(768, 504, 1);
  const run = (ms: number): void => {
    t += ms;
    const now = queue.splice(0);
    now.forEach((cb) => cb());
  };
  /** The top of the first lower counter as drawn last (its lozenge's smallest y). */
  const firstLowerTop = (): number => {
    const six = fake.fills.filter((f) => f.points.length === 6 && f.stops !== null);
    const last = six.slice(-5); // one column: the last five lozenges drawn
    return Math.min(...(last[1]?.points.map((p) => p.y) ?? [0]));
  };
  return { view, run, firstLowerTop, queued: () => queue.length };
}

describe('the slide (screens-look P12 in the view, Req 2.6)', () => {
  it('starts in the same turn as the change, moves the counter monotonically, and is done at 150 ms', () => {
    fc.assert(
      fc.property(fc.constantFrom<0 | 1 | 2 | 3 | 4>(0, 1, 2, 3, 4), fc.constantFrom<0 | 1 | 2 | 3 | 4>(0, 1, 2, 3, 4), (a, b) => {
        fc.pre(a !== b && (a === 0 || b === 0));
        const t = make(true);
        t.view.update({ board: board(a), mode: 'visible', liveText: '' });
        const from = t.firstLowerTop();
        t.view.update({ board: board(b), mode: 'visible', liveText: '' });
        expect(t.view.element.dataset['moving']).toBe('true'); // visible in the same turn
        const ys = [t.firstLowerTop()];
        for (let ms = 0; ms < LOOK_BEAD_SLIDE_MS + 50; ms += 25) {
          t.run(25);
          ys.push(t.firstLowerTop());
        }
        const to = ys[ys.length - 1] as number;
        expect(Math.abs(ys[0] as number - from)).toBeLessThan(1e-6); // it starts where it was
        const sign = Math.sign(to - from);
        for (let i = 1; i < ys.length; i++) expect(((ys[i] as number) - (ys[i - 1] as number)) * sign).toBeGreaterThanOrEqual(-1e-6);
        expect(t.view.element.dataset['moving']).toBeUndefined();
        expect(t.queued()).toBe(0); // no frame is asked for once it is still
        t.view.destroy();
      }),
    );
  });

  it('under reduced motion moves the counter at once and asks for no frame', () => {
    const t = make(false);
    t.view.update({ board: board(0), mode: 'visible', liveText: '' });
    const from = t.firstLowerTop();
    t.view.update({ board: board(1), mode: 'visible', liveText: '' });
    expect(t.view.element.dataset['moving']).toBeUndefined();
    expect(t.firstLowerTop()).not.toBe(from);
    expect(t.queued()).toBe(0);
    t.view.destroy();
  });
});

describe('a resize is not a move', () => {
  it('draws the board at the new size at once, with no slide, even with motion on', () => {
    const t = make(true);
    t.view.update({ board: board(1), mode: 'visible', liveText: '' });
    t.view.resize(768, 425, 1);
    expect(t.view.element.dataset['moving']).toBeUndefined();
    expect(t.queued()).toBe(0);
    t.view.update({ board: board(1), mode: 'visible', liveText: '' });
    expect(t.view.element.dataset['moving']).toBeUndefined();
    t.view.destroy();
  });
});

describe('the shake (Req 2.16, 2.18)', () => {
  it('shakes the named column once for LOOK_SHAKE_MS, and not at all under reduced motion', () => {
    const t = make(true);
    t.view.update({ board: board(0), mode: 'visible', liveText: '' });
    t.view.shake(0);
    expect(t.view.element.dataset['shake']).toBe('0');
    for (let ms = 0; ms <= LOOK_SHAKE_MS; ms += 50) t.run(50);
    expect(t.view.element.dataset['shake']).toBeUndefined();
    t.view.destroy();
    const r = make(false);
    r.view.update({ board: board(0), mode: 'visible', liveText: '' });
    r.view.shake(0);
    expect(r.view.element.dataset['shake']).toBeUndefined();
    r.view.destroy();
  });
});

import { describe, expect, it } from 'vitest';
import { HAND_INDEX_TIP } from '../constants';
import type { Landmark, LandmarkFrame, RequiredPartName, Side } from '../types/frame';
import type { Stroke } from '../types/stroke';
import { createAirPenController, type AirPenController } from './airPenController';
import { createAttemptStore } from './attemptStore';

const lm = (x: number, y: number): Landmark => ({ x, y, z: 0, visibility: 1 });
const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((k) => [k, { detected: true, confidence: 1 }])) as LandmarkFrame['parts'];
function frame(side: Side | null, x: number, y: number, t: number, low = false): LandmarkFrame {
  const hand = Array.from({ length: 21 }, (_, i) => (i === HAND_INDEX_TIP ? lm(x, y) : lm(0.5, 0.5)));
  return { t, aspect: 1, confidence: low ? 0.1 : 1, lowConfidence: low, ...(side ? { hands: { [side]: hand } } : {}), parts };
}

/** A fake gate: the test calls setActive the way the session gate's effects would. */
function setup(opts: { penHand?: Side; active?: boolean } = {}) {
  const store = createAttemptStore();
  const delivered: Stroke[] = [];
  const c = createAirPenController({ penHand: opts.penHand ?? 'right', store, initialActive: opts.active ?? true, onStroke: (s) => void delivered.push(s) });
  let notifications = 0;
  c.subscribe(() => void notifications++);
  return { c, store, delivered, notifications: () => notifications };
}
const write = (c: AirPenController, xs: number[], t0 = 0, side: Side = 'right'): void => xs.forEach((x, i) => c.onFrame(frame(side, x, 0.5, t0 + i), true));

describe('air-pen controller with fake frames and a fake gate (11.3)', () => {
  it('pen-down starts a stroke, frames add points, and pen-up delivers it to the buffer and the callback (Req 3.3)', () => {
    const s = setup();
    s.c.setPen(true);
    write(s.c, [0.9, 0.7, 0.5]);
    expect(s.c.trail().open?.points).toHaveLength(3);
    expect(s.c.trail().penDown).toBe(true);
    expect(s.delivered).toEqual([]); // nothing is delivered until pen-up
    s.c.setPen(false);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0]!.source).toBe('air');
    expect(s.store.state().strokes).toEqual(s.delivered);
    expect(s.c.trail().open).toBeNull();
    expect(s.c.trail().strokes).toHaveLength(1);
  });

  it('adds no point while the pen is up', () => {
    const s = setup();
    write(s.c, [0.9, 0.5]);
    s.c.setPen(true);
    s.c.setPen(false);
    expect(s.delivered).toEqual([]);
    expect(s.c.trail().open).toBeNull();
  });

  it('a pause discards the open stroke only: strokes already completed stay in the buffer (Req 3.8)', () => {
    const s = setup();
    s.c.setPen(true);
    write(s.c, [0.9, 0.5]);
    s.c.setPen(false);
    s.c.setPen(true);
    write(s.c, [0.8, 0.6], 10);
    expect(s.c.trail().open?.points).toHaveLength(2);
    s.c.setActive(false); // Paused or Tracking_Loss
    expect(s.c.trail().open).toBeNull();
    write(s.c, [0.3, 0.2], 20); // frames while paused add nothing
    s.c.setPen(false);
    expect(s.delivered).toHaveLength(1); // the completed first stroke only
    expect(s.store.state().strokes).toHaveLength(1);
    expect(s.c.trail().strokes).toHaveLength(1);
  });

  it('with the pen still down after the gate returns, a new stroke starts and never joins the old one', () => {
    const s = setup();
    s.c.setPen(true);
    write(s.c, [0.9, 0.5]);
    s.c.setActive(false);
    s.c.setActive(true);
    write(s.c, [0.2, 0.1], 30);
    s.c.setPen(false);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0]!.points.map((p) => p.t)).toEqual([30, 31]);
  });

  it('tracks whether the pen hand is visible from every frame, including ones that add no point', () => {
    const s = setup();
    expect(s.c.view().handVisible).toBe(false);
    s.c.onFrame(frame('right', 0.5, 0.5, 0), true);
    expect(s.c.view().handVisible).toBe(true);
    s.c.onFrame(frame('left', 0.5, 0.5, 1), true); // the other hand only
    expect(s.c.view().handVisible).toBe(false);
    s.c.onFrame(frame('right', 0.5, 0.5, 2, true), true); // low confidence
    expect(s.c.view().handVisible).toBe(false);
    s.c.onFrame(frame(null, 0, 0, 3), true);
    expect(s.c.view().handVisible).toBe(false);
    s.c.onFrame(frame('right', 0.5, 0.5, 4), false); // visible but not normalisable: still seen, just not drawn
    expect(s.c.view().handVisible).toBe(true);
  });

  it('uses the pen hand it was given', () => {
    const s = setup({ penHand: 'left' });
    s.c.setPen(true);
    write(s.c, [0.9, 0.5], 0, 'right');
    expect(s.c.trail().open).toBeNull();
    write(s.c, [0.9, 0.5], 10, 'left');
    expect(s.c.trail().open?.points).toHaveLength(2);
  });

  it('notifies only when the view changes or a stroke is delivered, not for every fingertip sample', () => {
    const s = setup();
    s.c.setPen(true);
    const before = s.notifications();
    write(s.c, [0.9, 0.8, 0.7, 0.6, 0.5, 0.4]);
    expect(s.notifications() - before).toBe(1); // the hand became visible once
    s.c.setPen(true); // no change
    s.c.setActive(true); // no change
    expect(s.notifications() - before).toBe(1);
    s.c.setPen(false);
    expect(s.notifications() - before).toBe(2);
  });

  it('starts inactive when the gate is not Active, and draws nothing until it is', () => {
    const s = setup({ active: false });
    s.c.setPen(true);
    write(s.c, [0.9, 0.5]);
    expect(s.c.trail().open).toBeNull();
    s.c.setActive(true);
    write(s.c, [0.9, 0.5], 10);
    expect(s.c.trail().open?.points).toHaveLength(2);
  });

  it('destroy discards the open stroke and empties the buffer', () => {
    const s = setup();
    s.c.setPen(true);
    write(s.c, [0.9, 0.5]);
    s.c.setPen(false);
    s.c.setPen(true);
    write(s.c, [0.8, 0.4], 10);
    s.c.destroy();
    expect(s.c.trail()).toEqual({ strokes: [], open: null, penDown: false });
    expect(s.store.state().strokes).toEqual([]);
  });
});

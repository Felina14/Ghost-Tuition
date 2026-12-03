import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_STROKE_POINTS, MIN_STROKE_POINT_DISTANCE } from '../board/constants';
import type { Stroke, StrokePoint } from '../../../skeleton/index';
import { initialTouchState, stepTouch, type PointerKind, type TouchInput, type TouchState } from './touch';

const W = 400;
const ptr = (kind: PointerKind, pointerId: number, x: number, y: number, t: number, isPrimary = true): TouchInput => ({ kind, pointerId, isPrimary, x, y, t });

function run(inputs: readonly TouchInput[], active = true, width = W) {
  let state: TouchState = initialTouchState(active);
  const delivered: Stroke[] = [];
  const states: TouchState[] = [];
  for (const i of inputs) {
    const r = stepTouch(state, i, width);
    state = r.state;
    if (r.delivered) delivered.push(r.delivered);
    states.push(state);
  }
  return { state, delivered, states };
}

describe('touch model (unit)', () => {
  it('down, moves and up deliver one touch stroke with points in width units', () => {
    const { delivered, state } = run([ptr('down', 1, 40, 80, 0), ptr('move', 1, 120, 80, 10), ptr('up', 1, 200, 160, 20)]);
    expect(state.open).toBeNull();
    expect(delivered).toEqual([{ source: 'touch', points: [{ x: 0.1, y: 0.2, t: 0 }, { x: 0.3, y: 0.2, t: 10 }, { x: 0.5, y: 0.4, t: 20 }] }]);
  });

  it('exposes the open stroke for drawing the trail while the finger is down', () => {
    const { state } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, 100, 0, 5)]);
    expect(state.open?.stroke.points).toHaveLength(2);
    expect(state.open?.pointerId).toBe(1);
  });

  it('ignores non-primary pointers, also while a stroke is open (Req 2.4)', () => {
    const { delivered, state } = run([
      ptr('down', 1, 0, 0, 0),
      ptr('down', 2, 300, 300, 1, false),
      ptr('move', 2, 350, 350, 2, false),
      ptr('up', 2, 350, 350, 3, false),
      ptr('move', 1, 100, 0, 4),
      ptr('up', 1, 200, 0, 5),
    ]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points.map((p) => p.x)).toEqual([0, 0.25, 0.5]);
    expect(state.open).toBeNull();
  });

  it('pointercancel discards the stroke and delivers nothing (Req 2.5)', () => {
    const { delivered, state } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, 100, 0, 1), ptr('cancel', 1, 0, 0, 2)]);
    expect(delivered).toEqual([]);
    expect(state.open).toBeNull();
  });

  it('lostpointercapture without pointerup delivers what was drawn', () => {
    const { delivered } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, 100, 0, 1), ptr('lostcapture', 1, 0, 0, 2)]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points).toHaveLength(2);
  });

  it('a tap (down then up on the same spot) delivers a one-point stroke; judging rejects it later', () => {
    const { delivered } = run([ptr('down', 1, 10, 10, 0), ptr('up', 1, 10, 10, 1)]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points).toHaveLength(1);
  });

  it('a new primary pointer id while a stroke is open discards the old stroke and starts a new one', () => {
    const { delivered, state } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, 100, 0, 1), ptr('down', 2, 200, 200, 2)]);
    expect(delivered).toEqual([]);
    expect(state.open?.pointerId).toBe(2);
    expect(state.open?.stroke.points).toHaveLength(1);
  });

  it('ignores a repeated down of the same open pointer', () => {
    const { state } = run([ptr('down', 1, 0, 0, 0), ptr('down', 1, 100, 100, 1)]);
    expect(state.open?.stroke.points).toHaveLength(1);
  });

  it('drops points closer than the minimum distance', () => {
    const tiny = W * MIN_STROKE_POINT_DISTANCE * 0.5;
    const { delivered } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, tiny, 0, 1), ptr('up', 1, tiny, 0, 2)]);
    expect(delivered[0]?.points).toHaveLength(1);
  });

  it('ends and delivers a stroke that reaches the point cap, then ignores that pointer until the next down', () => {
    const inputs: TouchInput[] = [ptr('down', 1, 0, 0, 0)];
    for (let i = 1; i <= MAX_STROKE_POINTS + 5; i += 1) inputs.push(ptr('move', 1, i * 10, 0, i));
    const { delivered, state } = run(inputs);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points).toHaveLength(MAX_STROKE_POINTS);
    expect(state.open).toBeNull();
  });

  it('ignores all pointer events while the gate is not Active, and discards an open stroke when it stops being Active', () => {
    const off = run([ptr('down', 1, 0, 0, 0), ptr('up', 1, 100, 0, 1)], false);
    expect(off.delivered).toEqual([]);
    expect(off.state.open).toBeNull();
    const { delivered, state } = run([ptr('down', 1, 0, 0, 0), ptr('move', 1, 100, 0, 1), { kind: 'gate', active: false }, ptr('up', 1, 200, 0, 2)]);
    expect(delivered).toEqual([]);
    expect(state.open).toBeNull();
    expect(state.active).toBe(false);
    // And input works again once the gate is Active.
    const again = run([{ kind: 'gate', active: false }, { kind: 'gate', active: true }, ptr('down', 1, 0, 0, 0), ptr('up', 1, 100, 0, 1)]);
    expect(again.delivered).toHaveLength(1);
  });

  it('is a no-op for a canvas width that is not positive and finite', () => {
    for (const w of [0, -5, Number.NaN, Infinity]) {
      const r = run([ptr('down', 1, 1, 1, 0), ptr('up', 1, 5, 5, 1)], true, w);
      expect(r.delivered).toEqual([]);
      expect(r.state.open).toBeNull();
    }
  });

  it('ignores a down with a non-finite coordinate', () => {
    expect(run([ptr('down', 1, Number.NaN, 0, 0)]).state.open).toBeNull();
  });

  it('does not change the state it was given', () => {
    const s0 = run([ptr('down', 1, 0, 0, 0)]).state;
    const copy = JSON.parse(JSON.stringify(s0));
    stepTouch(s0, ptr('up', 1, 100, 0, 1), W);
    expect(s0).toEqual(copy);
  });
});

// P47. An imperative oracle written independently of the reducer.
const kindArb: fc.Arbitrary<PointerKind> = fc.constantFrom('down', 'move', 'up', 'cancel', 'lostcapture');
const inputArb: fc.Arbitrary<TouchInput> = fc.oneof(
  { weight: 8, arbitrary: fc.record({ kind: kindArb, pointerId: fc.integer({ min: 1, max: 3 }), isPrimary: fc.boolean(), x: fc.integer({ min: 0, max: 400 }), y: fc.integer({ min: 0, max: 400 }), t: fc.constant(0) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('gate' as const), active: fc.boolean() }) },
);

function oracle(inputs: readonly TouchInput[], width: number, startActive: boolean): Stroke[] {
  const out: Stroke[] = [];
  let active = startActive;
  let id: number | null = null;
  let pts: StrokePoint[] = [];
  const add = (x: number, y: number, t: number): boolean => {
    const p = { x: x / width, y: y / width, t };
    const last = pts[pts.length - 1];
    if (last !== undefined && Math.hypot(p.x - last.x, p.y - last.y) < MIN_STROKE_POINT_DISTANCE) return false;
    pts.push(p);
    return true;
  };
  inputs.forEach((e, index) => {
    const ev = e.kind === 'gate' ? e : { ...e, t: index };
    if (ev.kind === 'gate') {
      active = ev.active;
      if (!active) { id = null; pts = []; }
      return;
    }
    if (!active || !ev.isPrimary) return;
    if (ev.kind === 'down') {
      if (id === ev.pointerId) return;
      id = ev.pointerId;
      pts = [];
      add(ev.x, ev.y, ev.t);
    } else if (id === ev.pointerId) {
      if (ev.kind === 'move') {
        add(ev.x, ev.y, ev.t);
        if (pts.length >= MAX_STROKE_POINTS) { out.push({ source: 'touch', points: pts }); id = null; pts = []; }
      } else if (ev.kind === 'up') {
        add(ev.x, ev.y, ev.t);
        out.push({ source: 'touch', points: pts });
        id = null; pts = [];
      } else if (ev.kind === 'lostcapture') {
        out.push({ source: 'touch', points: pts });
        id = null; pts = [];
      } else { id = null; pts = []; }
    }
  });
  return out;
}

describe('P47 pointer capture model', () => {
  const indexed = (inputs: readonly TouchInput[]): TouchInput[] => inputs.map((e, i) => (e.kind === 'gate' ? e : { ...e, t: i }));

  it('delivers exactly what an independent oracle expects, as touch strokes', () => {
    fc.assert(
      fc.property(fc.array(inputArb, { maxLength: 60 }), fc.boolean(), (raw, startActive) => {
        const inputs = indexed(raw);
        const got = run(inputs, startActive).delivered;
        expect(got).toEqual(oracle(inputs, W, startActive));
        for (const s of got) {
          expect(s.source).toBe('touch');
          expect(s.points.length).toBeGreaterThanOrEqual(1);
        }
      }),
    );
  });

  it('only primary pointers build strokes: with no primary pointer nothing is ever delivered or open', () => {
    fc.assert(
      fc.property(fc.array(inputArb, { maxLength: 60 }), (raw) => {
        const inputs = indexed(raw).map((e): TouchInput => (e.kind === 'gate' ? e : { ...e, isPrimary: false }));
        const r = run(inputs);
        expect(r.delivered).toEqual([]);
        expect(r.states.every((s) => s.open === null)).toBe(true);
      }),
    );
  });

  it('a cancel of the open pointer never delivers, and leaves nothing open', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 400 })), { minLength: 1, maxLength: 20 }), (pts) => {
        const inputs: TouchInput[] = pts.map(([x, y], i) => ptr(i === 0 ? 'down' : 'move', 1, x, y, i));
        inputs.push(ptr('cancel', 1, 0, 0, 99), ptr('up', 1, 5, 5, 100));
        const r = run(inputs);
        expect(r.delivered).toEqual([]);
        expect(r.state.open).toBeNull();
      }),
    );
  });

  it('input while the gate is not Active changes nothing, and losing Active discards the open stroke', () => {
    fc.assert(
      fc.property(fc.array(inputArb.filter((e) => e.kind !== 'gate'), { maxLength: 40 }), fc.array(inputArb.filter((e) => e.kind !== 'gate'), { maxLength: 40 }), (before, during) => {
        const inputs: TouchInput[] = [...before, { kind: 'gate', active: false }, ...during];
        const r = run(inputs);
        const atGate = run([...before, { kind: 'gate', active: false }]);
        expect(r.state).toEqual(atGate.state);
        expect(r.state.open).toBeNull();
        expect(r.delivered).toEqual(atGate.delivered);
      }),
    );
  });
});

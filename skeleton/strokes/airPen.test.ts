import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HAND_INDEX_TIP, MAX_STROKE_POINTS } from '../constants';
import type { Landmark, LandmarkFrame, RequiredPartName, Side } from '../types/frame';
import type { Stroke } from '../types/stroke';
import { airPenPoint, INITIAL_AIR_PEN_STATE, stepAirPen, type AirPenInput, type AirPenState } from './airPen';
import { normaliseStrokes } from './normalise';
import { initialTouchState, stepTouch, type TouchState } from './touch';

const lm = (x: number, y: number): Landmark => ({ x, y, z: 0, visibility: 1 });
const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((k) => [k, { detected: true, confidence: 1 }])) as LandmarkFrame['parts'];

/** A raw frame whose index fingertip of `side` is at (x, y) in image fractions. */
function frame(side: Side, x: number, y: number, t: number, opts: { aspect?: number; low?: boolean; other?: Side } = {}): LandmarkFrame {
  const hand = Array.from({ length: 21 }, (_, i) => (i === HAND_INDEX_TIP ? lm(x, y) : lm(0.5, 0.5)));
  return { t, aspect: opts.aspect ?? 4 / 3, confidence: opts.low ? 0.1 : 1, lowConfidence: opts.low ?? false, hands: { [side]: hand }, parts };
}
const noHand = (t: number, low = false): LandmarkFrame => ({ t, aspect: 4 / 3, confidence: low ? 0.1 : 1, lowConfidence: low, parts });

function run(inputs: readonly AirPenInput[], penHand: Side = 'right', start: AirPenState = INITIAL_AIR_PEN_STATE) {
  let state = start;
  const delivered: Stroke[] = [];
  for (const i of inputs) {
    const r = stepAirPen(state, i, penHand);
    state = r.state;
    if (r.delivered) delivered.push(r.delivered);
  }
  return { state, delivered };
}
const f = (raw: LandmarkFrame, normalisable = true): AirPenInput => ({ kind: 'frame', raw, normalisable });

describe('airPenPoint', () => {
  it('reflects x and divides y by the aspect ratio', () => {
    expect(airPenPoint(frame('right', 0.25, 0.6, 7, { aspect: 2 }), 'right')).toEqual({ x: 0.75, y: 0.3, t: 7 });
  });
  it('reads the hand named by penHand and nothing else', () => {
    const only = frame('left', 0.2, 0.2, 0);
    expect(airPenPoint(only, 'right')).toBeNull();
    expect(airPenPoint(only, 'left')).not.toBeNull();
  });
  it('gives null for a low-confidence frame, a missing hand, a short landmark list or bad numbers', () => {
    expect(airPenPoint(frame('right', 0.5, 0.5, 0, { low: true }), 'right')).toBeNull();
    expect(airPenPoint(noHand(0), 'right')).toBeNull();
    expect(airPenPoint({ ...noHand(0), hands: { right: [lm(0, 0)] } }, 'right')).toBeNull();
    expect(airPenPoint(frame('right', Number.NaN, 0.5, 0), 'right')).toBeNull();
    expect(airPenPoint({ ...frame('right', 0.5, 0.5, 0), aspect: 0 }, 'right')).toBeNull();
  });
});

describe('air-pen core (unit)', () => {
  it('pen-down, good frames, pen-up deliver one air stroke (Req 3.2, 3.3)', () => {
    const { delivered, state } = run([{ kind: 'pen', down: true }, f(frame('right', 0.9, 0.1, 0)), f(frame('right', 0.5, 0.1, 10)), { kind: 'pen', down: false }]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.source).toBe('air');
    expect(delivered[0]?.points.map((p) => p.t)).toEqual([0, 10]);
    expect(state.open).toBeNull();
    expect(state.penDown).toBe(false);
  });

  it('adds no point while the pen is up', () => {
    const { delivered, state } = run([f(frame('right', 0.9, 0.1, 0)), f(frame('right', 0.5, 0.5, 10))]);
    expect(delivered).toEqual([]);
    expect(state.open).toBeNull();
  });

  it('skips frames with a missing pen hand, low confidence or not normalisable, and keeps the open stroke (Req 3.7)', () => {
    const { delivered, state } = run([
      { kind: 'pen', down: true },
      f(frame('right', 0.9, 0.1, 0)),
      f(noHand(5)),
      f(frame('left', 0.3, 0.3, 6)),
      f(frame('right', 0.5, 0.5, 7, { low: true })),
      f(frame('right', 0.5, 0.5, 8), false),
      f(frame('right', 0.5, 0.1, 10)),
    ]);
    expect(delivered).toEqual([]);
    expect(state.open?.points.map((p) => p.t)).toEqual([0, 10]);
  });

  it('pen-up with nothing drawn delivers nothing', () => {
    expect(run([{ kind: 'pen', down: true }, { kind: 'pen', down: false }]).delivered).toEqual([]);
  });

  it('discards the open stroke when the gate stops being Active, keeps strokes already delivered, and delivers nothing for the open one (Req 3.8)', () => {
    const { delivered, state } = run([
      { kind: 'pen', down: true },
      f(frame('right', 0.9, 0.1, 0)),
      f(frame('right', 0.5, 0.1, 10)),
      { kind: 'pen', down: false },
      { kind: 'pen', down: true },
      f(frame('right', 0.2, 0.2, 20)),
      { kind: 'gate', active: false },
      f(frame('right', 0.8, 0.8, 30)),
      { kind: 'pen', down: false },
    ]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points.map((p) => p.t)).toEqual([0, 10]);
    expect(state.open).toBeNull();
  });

  it('with the pen still down after the gate returns, a new stroke starts at the next good point and never joins the old one', () => {
    const { delivered } = run([
      { kind: 'pen', down: true },
      f(frame('right', 0.9, 0.1, 0)),
      { kind: 'gate', active: false },
      { kind: 'gate', active: true },
      f(frame('right', 0.1, 0.9, 40)),
      f(frame('right', 0.3, 0.9, 50)),
      { kind: 'pen', down: false },
    ]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points.map((p) => p.t)).toEqual([40, 50]);
  });

  it('records a pen-down made while the gate is not Active but draws nothing until it is', () => {
    const { delivered } = run([{ kind: 'gate', active: false }, { kind: 'pen', down: true }, f(frame('right', 0.5, 0.5, 0)), { kind: 'gate', active: true }, f(frame('right', 0.5, 0.5, 5)), f(frame('right', 0.1, 0.1, 6)), { kind: 'pen', down: false }]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points.map((p) => p.t)).toEqual([5, 6]);
  });

  it('uses the pen hand it was given (left)', () => {
    const { delivered } = run([{ kind: 'pen', down: true }, f(frame('right', 0.1, 0.1, 0)), f(frame('left', 0.9, 0.1, 1)), f(frame('left', 0.2, 0.1, 2)), { kind: 'pen', down: false }], 'left');
    expect(delivered[0]?.points.map((p) => p.t)).toEqual([1, 2]);
  });

  it('delivers a stroke that reaches the point cap and starts a new one while the pen stays down', () => {
    const inputs: AirPenInput[] = [{ kind: 'pen', down: true }];
    for (let i = 0; i < MAX_STROKE_POINTS + 3; i += 1) inputs.push(f(frame('right', 0.01 + (i % 2) * 0.5, 0.01 + Math.floor(i / 2) * 0.0005, i)));
    const { delivered, state } = run(inputs);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.points).toHaveLength(MAX_STROKE_POINTS);
    expect(state.open?.points).toHaveLength(3);
  });

  it('does not change the state it was given', () => {
    const s0 = run([{ kind: 'pen', down: true }, f(frame('right', 0.5, 0.5, 0))]).state;
    const copy = JSON.parse(JSON.stringify(s0));
    stepAirPen(s0, { kind: 'pen', down: false }, 'right');
    stepAirPen(s0, { kind: 'gate', active: false }, 'right');
    expect(s0).toEqual(copy);
  });
});

// P37. Frames are tagged by what is wrong with them, so the oracle knows which points may exist.
type FrameKind = 'good' | 'low' | 'nohand' | 'wronghand' | 'notnorm';
const frameKind = fc.constantFrom<FrameKind>('good', 'low', 'nohand', 'wronghand', 'notnorm');
const badKind = fc.constantFrom<FrameKind>('low', 'nohand', 'wronghand', 'notnorm');
const pos = fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }));

function toInput(kind: FrameKind, x: number, y: number, t: number): AirPenInput {
  switch (kind) {
    case 'good': return f(frame('right', x, y, t));
    case 'low': return f(frame('right', x, y, t, { low: true }));
    case 'nohand': return f(noHand(t));
    case 'wronghand': return f(frame('left', x, y, t));
    case 'notnorm': return f(frame('right', x, y, t), false);
  }
}

describe('P37 loss and low-confidence frames never produce an air-pen stroke', () => {
  it('a stream of only bad frames, with any pen and gate changes, delivers nothing and never opens a stroke', () => {
    const ev = fc.oneof(
      fc.record({ k: fc.constant('frame' as const), kind: badKind, p: pos }),
      fc.record({ k: fc.constant('pen' as const), down: fc.boolean() }),
      fc.record({ k: fc.constant('gate' as const), active: fc.boolean() }),
    );
    fc.assert(
      fc.property(fc.array(ev, { maxLength: 80 }), (events) => {
        let state = INITIAL_AIR_PEN_STATE;
        events.forEach((e, t) => {
          const input: AirPenInput = e.k === 'frame' ? toInput(e.kind, e.p[0], e.p[1], t) : e.k === 'pen' ? { kind: 'pen', down: e.down } : { kind: 'gate', active: e.active };
          const r = stepAirPen(state, input, 'right');
          expect(r.delivered).toBeNull();
          state = r.state;
          expect(state.open).toBeNull();
        });
      }),
    );
  });

  it('with good and bad frames and loss intervals: no point comes from a bad frame or a lost interval, and no stroke spans a loss', () => {
    const ev = fc.oneof(
      { weight: 6, arbitrary: fc.record({ k: fc.constant('frame' as const), kind: frameKind, p: pos }) },
      { weight: 2, arbitrary: fc.record({ k: fc.constant('pen' as const), down: fc.boolean() }) },
      { weight: 2, arbitrary: fc.record({ k: fc.constant('gate' as const), active: fc.boolean() }) },
    );
    fc.assert(
      fc.property(fc.array(ev, { maxLength: 100 }), (events) => {
        let state = INITIAL_AIR_PEN_STATE;
        const okTimes = new Set<number>();
        const segmentOf = new Map<number, number>();
        let segment = 0;
        let active = true;
        const delivered: Stroke[] = [];
        events.forEach((e, t) => {
          if (e.k === 'gate' && e.active !== active) {
            active = e.active;
            if (!active) segment += 1; // a loss starts a new segment
          }
          if (e.k === 'frame' && e.kind === 'good' && active) {
            okTimes.add(t);
            segmentOf.set(t, segment);
          }
          const input: AirPenInput = e.k === 'frame' ? toInput(e.kind, e.p[0], e.p[1], t) : e.k === 'pen' ? { kind: 'pen', down: e.down } : { kind: 'gate', active: e.active };
          const r = stepAirPen(state, input, 'right');
          state = r.state;
          if (r.delivered) delivered.push(r.delivered);
          if (!active) expect(state.open).toBeNull();
        });
        for (const s of delivered) {
          expect(s.source).toBe('air');
          for (const p of s.points) expect(okTimes.has(p.t), `point at ${p.t} came from a bad frame or a lost interval`).toBe(true);
          expect(new Set(s.points.map((p) => segmentOf.get(p.t))).size).toBe(1);
        }
      }),
    );
  });

  it('a loss in the middle of a stroke discards only the open stroke', () => {
    fc.assert(
      fc.property(fc.array(pos, { minLength: 2, maxLength: 10 }), fc.array(pos, { minLength: 1, maxLength: 10 }), fc.array(pos, { minLength: 1, maxLength: 10 }), (first, open, after) => {
        const inputs: AirPenInput[] = [{ kind: 'pen', down: true }];
        let t = 0;
        first.forEach(([x, y]) => inputs.push(f(frame('right', x, y, t++))));
        inputs.push({ kind: 'pen', down: false }, { kind: 'pen', down: true });
        const openStart = t;
        open.forEach(([x, y]) => inputs.push(f(frame('right', x, y, t++))));
        inputs.push({ kind: 'gate', active: false });
        after.forEach(([x, y]) => inputs.push(f(frame('right', x, y, t++))));
        inputs.push({ kind: 'pen', down: false });
        const { delivered } = run(inputs);
        expect(delivered).toHaveLength(1); // the completed first stroke only
        expect(delivered[0]?.points.every((p) => p.t < openStart)).toBe(true);
      }),
    );
  });
});

// P36. Touch and air-pen build the same Stroke type from the same path.
const TOUCH_W = 512;
/** Points on a 1/1024 grid so every mapping below is exact in binary floating point. */
const gridPath = fc
  .array(fc.tuple(fc.integer({ min: 0, max: 1024 }), fc.integer({ min: 0, max: 1024 })), { minLength: 2, maxLength: 40 })
  .map((a) => a.map(([x, y]) => ({ x: x / 1024, y: y / 1024 })));

function viaTouch(path: readonly { x: number; y: number }[]): Stroke {
  let s: TouchState = initialTouchState(true);
  let out: Stroke | null = null;
  path.forEach((p, i) => {
    const r = stepTouch(s, { kind: i === 0 ? 'down' : i === path.length - 1 ? 'up' : 'move', pointerId: 1, isPrimary: true, x: p.x * TOUCH_W, y: p.y * TOUCH_W, t: i }, TOUCH_W);
    s = r.state;
    if (r.delivered) out = r.delivered;
  });
  if (out === null) {
    const r = stepTouch(s, { kind: 'lostcapture', pointerId: 1, isPrimary: true, x: 0, y: 0, t: path.length }, TOUCH_W);
    out = r.delivered;
  }
  return out as unknown as Stroke;
}

function viaAir(path: readonly { x: number; y: number }[], aspect: number): Stroke {
  // Frames that invert the mapping: raw.x = 1 - x, raw.y = y * aspect.
  const inputs: AirPenInput[] = [{ kind: 'pen', down: true }, ...path.map((p, i) => f(frame('right', 1 - p.x, p.y * aspect, i, { aspect }))), { kind: 'pen', down: false }];
  const { delivered } = run(inputs);
  return delivered[0] as Stroke;
}

describe('P36 touch and air-pen equivalence', () => {
  it('the same path gives the same keys, differing only in source, and identical Normalised_Strokes', () => {
    fc.assert(
      fc.property(gridPath, fc.constantFrom(0.5, 1, 2, 4), (path, aspect) => {
        const touch = viaTouch(path);
        const air = viaAir(path, aspect);
        expect(touch).toBeDefined();
        expect(air).toBeDefined();
        expect(Object.keys(touch)).toEqual(Object.keys(air));
        expect(touch.source).toBe('touch');
        expect(air.source).toBe('air');
        expect({ ...touch, source: 'x' }).toEqual({ ...air, source: 'x' });
        const a = normaliseStrokes([touch]);
        const b = normaliseStrokes([air]);
        expect(a).toEqual(b);
        if (a !== null) expect(Object.keys(a.strokes[0] ?? {})).toEqual(['points']);
      }),
    );
  });

  it('with any aspect ratio the normalised strokes agree within floating-point tolerance', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true })), { minLength: 2, maxLength: 30 }), fc.double({ min: 0.3, max: 3, noNaN: true }), (xy, aspect) => {
        const path = xy.map(([x, y]) => ({ x, y }));
        const a = normaliseStrokes([viaTouch(path)]);
        const b = normaliseStrokes([viaAir(path, aspect)]);
        expect(a === null).toBe(b === null);
        if (a && b) {
          expect(a.strokes[0]!.points.length).toBe(b.strokes[0]!.points.length);
          a.strokes[0]!.points.forEach((p, i) => {
            const q = b.strokes[0]!.points[i]!;
            expect(Math.abs(p.x - q.x)).toBeLessThan(1e-9);
            expect(Math.abs(p.y - q.y)).toBeLessThan(1e-9);
          });
        }
      }),
    );
  });

  it('a hand moving to the writer\'s right (to image-left, as the unmirrored camera sees it) draws left to right, like a finger on a touch screen', () => {
    const { delivered } = run([{ kind: 'pen', down: true }, f(frame('right', 0.9, 0.5, 0)), f(frame('right', 0.5, 0.5, 1)), f(frame('right', 0.1, 0.5, 2)), { kind: 'pen', down: false }]);
    const xs = delivered[0]!.points.map((p) => p.x);
    expect(xs[0]).toBeCloseTo(0.1, 12);
    expect(xs[1]).toBeCloseTo(0.5, 12);
    expect(xs[2]).toBeCloseTo(0.9, 12);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });
});

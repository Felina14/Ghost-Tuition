import fc from 'fast-check';
import { SIDE_BORDER_TOLERANCE } from '../../../skeleton/index';
import { describe, expect, it } from 'vitest';
import { advance, initialAir } from '../airGesture';
import type { AirEvent, AirInput } from '../airGesture';
import { AIR_ZONE_FROM, AIR_ZONE_TO, ATTEMPT_HOLD_MS, BEAD_PITCH_AIR, BEAM_Y_AIR, DIRECTION_MIN_TRAVEL, FINGER_DOMINANCE_MARGIN, FINGER_MOVE_MIN, GESTURE_START_MOVE, GESTURE_TIMEOUT_MS, REST_STEP_EPS } from '../constants';
import type { AirState, Finger } from '../types';
import { FRAME_MS, RAW_PER_UNIT, REST_TIP_X, REST_TIP_Y, ZONE_X, gestureFrames, handFrame } from './helpers';

const FINGERS: readonly Finger[] = ['thumb', 'index', 'other'];
/** The default ramp length of `gestureFrames`. */
const RAMP_FRAMES = 6;

interface Run {
  readonly events: ReadonlyArray<{ readonly at: number; readonly event: AirEvent }>;
  readonly air: AirState;
}

function run(frames: readonly AirInput[], moves = 0, from: AirState = initialAir()): Run {
  let air = from;
  const events: Array<{ at: number; event: AirEvent }> = [];
  for (const f of frames) {
    const r = advance(air, f, moves);
    air = r.air;
    for (const event of r.events) events.push({ at: f.t, event });
  }
  return { events, air };
}

/** Hand-written reference for the finger decision (A17). Returns null when the reference says "avoid, too close to a threshold". */
function reference(
  disp: Record<Finger, number>,
  dy: Record<Finger, number>,
  primary: Finger,
  tipStartY: number,
  zone: 0 | 1 | 2,
): { kind: 'none' } | { kind: 'ambiguous' } | { kind: 'move'; finger: Finger; bead: 'upper' | 'lower'; direction: 'set' | 'remove'; count: number; rod: number } | 'skip' {
  const sorted = [...FINGERS].sort((a, b) => disp[b] - disp[a]);
  const best = sorted[0] as Finger;
  const second = sorted[1] as Finger;
  const b = disp[best];
  if (Math.abs(b - GESTURE_START_MOVE) < 1e-6 || Math.abs(b - FINGER_MOVE_MIN) < 1e-6 || Math.abs(b - disp[second] - FINGER_DOMINANCE_MARGIN) < 1e-6) return 'skip';
  if (b < GESTURE_START_MOVE) return { kind: 'none' };
  // design.md "Air gesture detection" step 1 and 2: a finger leaves the rest pose only when it moves REST_STEP_EPS or more between two frames.
  // gestureFrames spreads each move over RAMP_FRAMES frames, so a flex whose per-frame step stays under REST_STEP_EPS is slow drift and opens nothing.
  const step = b / RAMP_FRAMES;
  if (Math.abs(step - REST_STEP_EPS) < 1e-6) return 'skip';
  if (step < REST_STEP_EPS) return { kind: 'none' };
  if (b < FINGER_MOVE_MIN || b - disp[second] < FINGER_DOMINANCE_MARGIN) return { kind: 'ambiguous' };
  const startY = tipStartY + (REST_TIP_Y[best] - REST_TIP_Y[primary]) * RAW_PER_UNIT;
  if (Math.abs(startY - BEAM_Y_AIR) < 1e-6) return 'skip';
  const travel = dy[best] * RAW_PER_UNIT;
  if (Math.abs(Math.abs(travel) - DIRECTION_MIN_TRAVEL) < 1e-6) return 'skip';
  if (Math.abs(travel) < DIRECTION_MIN_TRAVEL) return { kind: 'none' };
  // camera-mirror-fix: a fingertip that starts outside the zone guide (its vertical range) belongs to no rod, so no event.
  if (Math.abs(startY - AIR_ZONE_FROM) < 1e-6 || Math.abs(startY - AIR_ZONE_TO) < 1e-6) return 'skip';
  if (startY < AIR_ZONE_FROM || startY > AIR_ZONE_TO) return { kind: 'none' };
  const upper = startY < BEAM_Y_AIR;
  const ratio = Math.abs(travel) / BEAD_PITCH_AIR;
  if (!upper && Math.abs(ratio - Math.floor(ratio) - 0.5) < 1e-6) return 'skip';
  const startX = (ZONE_X[zone] as number) + (REST_TIP_X[best] - REST_TIP_X[primary]) * RAW_PER_UNIT;
  // camera-mirror-fix: a start within SIDE_BORDER_TOLERANCE of the edge between two zones belongs to no rod, so no event (never a mistake).
  const edgeGap = Math.min(Math.abs(startX - 1 / 3), Math.abs(startX - 2 / 3));
  if (Math.abs(edgeGap - SIDE_BORDER_TOLERANCE) < 1e-6) return 'skip';
  if (edgeGap < SIDE_BORDER_TOLERANCE) return { kind: 'none' };
  const rod = startX < 1 / 3 ? 0 : startX < 2 / 3 ? 1 : 2;
  const direction = upper ? (travel > 0 ? 'set' : 'remove') : travel < 0 ? 'set' : 'remove';
  const count = upper ? 1 : Math.min(4, Math.max(1, Math.round(ratio)));
  return { kind: 'move', finger: best, bead: upper ? 'upper' : 'lower', direction, count, rod };
}

const grid = fc.integer({ min: -150, max: 150 }).map((n) => n / 100);
const arbZone = fc.constantFrom<0 | 1 | 2>(0, 1, 2);
const arbFinger = fc.constantFrom(...FINGERS);

describe('A17: finger decision (Req 3.1, 3.2, 3.3, 3.5, 3.6, 3.7)', () => {
  it('chooses the finger, rod, bead, direction and count as the reference table says, with at most one event', () => {
    fc.assert(
      fc.property(grid, grid, grid, arbZone, arbFinger, fc.constantFrom(0.2, 0.42, 0.8), (dt, di, dr, zone, primary, tipStartY) => {
        const dy: Record<Finger, number> = { thumb: dt, index: di, other: dr };
        const disp: Record<Finger, number> = { thumb: Math.abs(dt), index: Math.abs(di), other: Math.abs(dr) };
        const expected = reference(disp, dy, primary, tipStartY, zone);
        fc.pre(expected !== 'skip');
        const others: Partial<Record<Finger, number>> = {};
        for (const f of FINGERS) if (f !== primary) others[f] = dy[f];
        const { events } = run(gestureFrames(primary, 0, dy[primary], zone, { tipStartY, others }));
        expect(events.length).toBeLessThanOrEqual(1);
        if (expected.kind === 'none') expect(events).toEqual([]);
        else if (expected.kind === 'ambiguous') expect(events.map((e) => e.event)).toEqual([{ type: 'ambiguous' }]);
        else expect(events.map((e) => e.event)).toEqual([{ type: 'move', move: { rod: expected.rod, bead: expected.bead, direction: expected.direction, count: expected.count, finger: expected.finger } }]);
      }),
    );
  });

  it('follows the direction and bead table for each finger (worked cases)', () => {
    const one = (finger: Finger, dy: number, tipStartY: number, zone: 0 | 1 | 2 = 1): AirEvent[] => run(gestureFrames(finger, 0, dy, zone, { tipStartY })).events.map((e) => e.event);
    // Lower region: a push up (negative y) is a Set, a pull down is a Remove.
    expect(one('thumb', -0.6, 0.8)).toEqual([{ type: 'move', move: { rod: 1, bead: 'lower', direction: 'set', count: 2, finger: 'thumb' } }]);
    expect(one('index', 0.6, 0.8)).toEqual([{ type: 'move', move: { rod: 1, bead: 'lower', direction: 'remove', count: 2, finger: 'index' } }]);
    // Upper region: down (toward the beam) is a Set, up is a Remove, always one bead.
    expect(one('index', 0.6, 0.42, 0)).toEqual([{ type: 'move', move: { rod: 0, bead: 'upper', direction: 'set', count: 1, finger: 'index' } }]);
    expect(one('index', -0.6, 0.42, 2)).toEqual([{ type: 'move', move: { rod: 2, bead: 'upper', direction: 'remove', count: 1, finger: 'index' } }]);
    // A big pull is capped at four beads.
    expect(one('index', 1.5, 0.8)).toEqual([{ type: 'move', move: { rod: 1, bead: 'lower', direction: 'remove', count: 4, finger: 'index' } }]);
    // A wrong finger is still reported as that finger (judging is the rule's job).
    expect(one('thumb', 0.6, 0.8)[0]).toMatchObject({ type: 'move', move: { finger: 'thumb', direction: 'remove' } });
    expect(one('other', 0.6, 0.8)[0]).toMatchObject({ type: 'move', move: { finger: 'other' } });
  });

  it('reads the rod from the raw x of the moving fingertip before it moved', () => {
    for (const zone of [0, 1, 2] as const) {
      const ev = run(gestureFrames('thumb', 0, -0.6, zone, { tipStartY: 0.8 })).events[0]?.event;
      expect(ev).toMatchObject({ type: 'move', move: { rod: zone } });
      expect(ZONE_X[zone]).toBeGreaterThan(zone === 0 ? 0 : zone === 1 ? 1 / 3 : 2 / 3);
    }
  });

  it('gives one ambiguous event when two fingers move about the same, and clears the gesture', () => {
    const r = run(gestureFrames('thumb', 0, -0.6, 1, { tipStartY: 0.8, others: { index: -0.6 } }));
    expect(r.events.map((e) => e.event)).toEqual([{ type: 'ambiguous' }]);
    expect(r.air.gesture).toBeNull();
  });

  it('gives one ambiguous event for a clear but small flex, and none under GESTURE_START_MOVE', () => {
    expect(run(gestureFrames('index', 0, -0.15, 1)).events.map((e) => e.event)).toEqual([{ type: 'ambiguous' }]);
    expect(run(gestureFrames('index', 0, -0.05, 1)).events).toEqual([]);
  });

  it('emits no event when the fingertip travel is under DIRECTION_MIN_TRAVEL but the flex is clear', () => {
    // A flex along x and z moves the fingertip a lot in the hand but not in raw y.
    expect(run(gestureFrames('thumb', 0.6, 0, 1, { tipStartY: 0.8 })).events).toEqual([]);
  });

  it('never emits the same move twice: still frames after a gesture add nothing', () => {
    const frames = gestureFrames('thumb', 0, -0.6, 1, { tipStartY: 0.8 });
    const last = frames[frames.length - 1] as AirInput;
    const extra = Array.from({ length: 60 }, (_, k) => handFrame({ t: last.t + (k + 1) * FRAME_MS, tips: { 4: [0, -0.6, 0] }, wristRaw: [(last.raw[0] as { x: number }).x, (last.raw[0] as { y: number }).y] }).input);
    const r = run([...frames, ...extra]);
    expect(r.events.filter((e) => e.event.type === 'move')).toHaveLength(1);
  });

  it('a whole-hand translation with a fixed finger shape emits nothing, with or without a move in the attempt', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.double({ min: 0.02, max: 0.12, noNaN: true }), fc.double({ min: 0, max: 6.28, noNaN: true })), { minLength: 5, maxLength: 80 }), fc.constantFrom(0, 1), (steps, moves) => {
        let x = 0.5;
        let y = 0.6;
        const frames = steps.map(([len, ang], k) => {
          x = Math.min(0.95, Math.max(0.05, x + len * Math.cos(ang)));
          y = Math.min(0.95, Math.max(0.05, y + len * Math.sin(ang)));
          return handFrame({ t: k * FRAME_MS, wristRaw: [x, y] }).input;
        });
        expect(run(frames, moves).events).toEqual([]);
      }),
    );
  });

  it('slow finger drift below the rest step never opens a gesture', () => {
    const frames = Array.from({ length: 120 }, (_, k) => handFrame({ t: k * FRAME_MS, tips: { 8: [0, -0.015 * k, 0] } }).input);
    const r = run(frames);
    expect(r.events).toEqual([]);
    expect(r.air.gesture).toBeNull();
  });

  it('closes a never-settling motion at GESTURE_TIMEOUT_MS with one event', () => {
    const frames = Array.from({ length: 70 }, (_, k) => handFrame({ t: k * FRAME_MS, tips: { 4: [0, -0.04 * k, 0] }, wristRaw: [ZONE_X[1], 0.8] }).input);
    const r = run(frames);
    const first = r.events[0];
    expect(first).toBeDefined();
    // The gesture starts at the last rest frame, so it closes about GESTURE_TIMEOUT_MS later.
    expect(first!.at).toBeGreaterThanOrEqual(GESTURE_TIMEOUT_MS);
    expect(first!.at).toBeLessThanOrEqual(GESTURE_TIMEOUT_MS + 2 * FRAME_MS);
  });
});

describe('attempt-end hold (Req 7.4)', () => {
  const still = (n: number, from = 0, x = 0.5, y = 0.7): AirInput[] => Array.from({ length: n }, (_, k) => handFrame({ t: from + k * FRAME_MS, wristRaw: [x, y] }).input);
  const frames = Math.ceil(ATTEMPT_HOLD_MS / FRAME_MS);

  it('fires once after ATTEMPT_HOLD_MS of stillness when the attempt has a move', () => {
    const r = run(still(frames * 3), 1);
    expect(r.events.map((e) => e.event)).toEqual([{ type: 'hold' }]);
    expect(r.events[0]!.at).toBeGreaterThanOrEqual(ATTEMPT_HOLD_MS);
    expect(r.events[0]!.at).toBeLessThanOrEqual(ATTEMPT_HOLD_MS + FRAME_MS);
  });

  it('never fires with no move in the attempt', () => {
    expect(run(still(frames * 3), 0).events).toEqual([]);
  });

  it('is cleared by movement, and fires again after a new stillness', () => {
    const wiggle = Array.from({ length: frames * 2 }, (_, k) => handFrame({ t: k * FRAME_MS, wristRaw: [0.5 + (k % 2) * 0.03, 0.7] }).input);
    expect(run(wiggle, 1).events).toEqual([]);
    const second = still(frames * 3, wiggle.length * FRAME_MS);
    expect(run([...wiggle, ...second], 1).events.map((e) => e.event)).toEqual([{ type: 'hold' }]);
    const again = run([...still(frames * 2), ...wiggle.map((f) => ({ ...f, t: f.t + frames * 2 * FRAME_MS })), ...still(frames * 2, frames * 2 * FRAME_MS + wiggle.length * FRAME_MS)], 1);
    expect(again.events.filter((e) => e.event.type === 'hold')).toHaveLength(2);
  });

  it('does not fire while a gesture is open', () => {
    const g = gestureFrames('thumb', 0, -0.6, 1, { tipStartY: 0.8, restFrames: 2, settleFrames: 1 });
    expect(run(g, 1).events.filter((e) => e.event.type === 'hold')).toEqual([]);
  });
});

describe('detector state', () => {
  it('is plain JSON at every step and the same input gives the same output (Req 3.8)', () => {
    fc.assert(
      fc.property(grid, grid, arbZone, arbFinger, (dt, di, zone, primary) => {
        const frames = gestureFrames(primary, 0, dt, zone, { tipStartY: 0.8, others: { index: di } });
        let a = initialAir();
        let b = initialAir();
        for (const f of frames) {
          const ra = advance(a, f, 0);
          const rb = advance(b, f, 0);
          expect(ra).toEqual(rb);
          expect(JSON.parse(JSON.stringify(ra.air))).toEqual(ra.air);
          a = ra.air;
          b = rb.air;
        }
      }),
    );
  });

  it('ignores a frame that is not later than the last, or has a non-finite or missing landmark', () => {
    const f1 = handFrame({ t: 100 }).input;
    const after = advance(initialAir(), f1, 0).air;
    expect(advance(after, handFrame({ t: 100, tips: { 8: [0, -1, 0] } }).input, 0).air).toBe(after);
    expect(advance(after, handFrame({ t: 50 }).input, 0).air).toBe(after);
    expect(advance(after, { ...f1, t: NaN }, 0).air).toBe(after);
    expect(advance(after, { ...f1, norm: f1.norm.slice(0, 5) }, 0).air).toBe(after);
    const bad = f1.raw.map((p, i) => (i === 8 ? { ...p, y: NaN } : p));
    expect(advance(after, { ...f1, t: 200, raw: bad }, 0).air).toBe(after);
  });

  it('uses only frame times: the same frames shifted in time give the same events', () => {
    const base = gestureFrames('index', 0, 0.6, 2, { tipStartY: 0.8 });
    const shifted = gestureFrames('index', 0, 0.6, 2, { tipStartY: 0.8, startT: 12345 });
    expect(run(base).events.map((e) => e.event)).toEqual(run(shifted).events.map((e) => e.event));
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CALIBRATION_HOLD_DURATION_MS, CONFIDENCE_THRESHOLD, HAND_HOLD_MS, LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import { requiredParts } from '../tracker/confidence';
import { lostRequiredParts } from './handNotices';
import type { PartStatus, RequiredPartName } from '../types/frame';
import { gateStep, initialGate, pauseStatus, PAUSE_MESSAGE, RESUME_MESSAGE, type GateEffect, type GateInput, type GateState } from './gate';

type Parts = Record<RequiredPartName, PartStatus>;
const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const partsOf = (detected: boolean, confidence = 1): Parts =>
  Object.fromEntries(ALL.map((n) => [n, { detected, confidence }])) as Parts;

const good = (t: number, normalisable = true): GateInput => ({ kind: 'frame', t, parts: partsOf(true), confidence: 1, normalisable });
const bad = (t: number): GateInput => ({ kind: 'frame', t, parts: partsOf(false, 0), confidence: 0, normalisable: true });
const launch = (nonCameraPath = false): GateInput => ({ kind: 'launch', needsTracking: true, required: ['head', 'leftHand'], nonCameraPath });

function run(state: GateState, inputs: readonly GateInput[]): { state: GateState; effects: GateEffect[][] } {
  const effects: GateEffect[][] = [];
  let s = state;
  for (const i of inputs) {
    const r = gateStep(s, i);
    s = r.state;
    effects.push([...r.effects]);
  }
  return { state: s, effects };
}

const calibrating = (): GateState => run(initialGate(), [launch(), { kind: 'confirmCamera' }, { kind: 'cameraGranted' }]).state;
const active = (): GateState => run(calibrating(), [good(0), good(CALIBRATION_HOLD_DURATION_MS)]).state;
const paused = (): GateState => run(active(), [bad(2000), bad(2000 + LOSS_DEBOUNCE_WINDOW_MS + 1)]).state;

describe('gate transition table', () => {
  it('Idle: launch with tracking -> Explaining, shows explanation', () => {
    const r = gateStep(initialGate(), launch());
    expect(r.state.phase).toBe('Explaining');
    expect(r.effects).toEqual([{ type: 'showExplanation' }]);
  });

  it('Idle: launch with a non-camera path -> Active, no tracker', () => {
    const r = gateStep(initialGate(), { kind: 'launch', needsTracking: false, required: [], nonCameraPath: true });
    expect(r.state.phase).toBe('Active');
    expect(r.effects).toEqual([]);
  });

  it('Explaining: confirmCamera stays and requests permission', () => {
    const s = gateStep(initialGate(), launch()).state;
    const r = gateStep(s, { kind: 'confirmCamera' });
    expect(r.state.phase).toBe('Explaining');
    expect(r.effects).toEqual([{ type: 'requestPermission' }]);
  });

  it('Explaining: permission granted -> Calibrating, starts tracker, holdSince null', () => {
    const s = gateStep(initialGate(), launch()).state;
    const r = gateStep(s, { kind: 'cameraGranted' });
    expect(r.state).toMatchObject({ phase: 'Calibrating', holdSince: null });
    expect(r.effects).toEqual([{ type: 'startTracker' }]);
  });

  it('Explaining: denied / no camera -> Idle with unavailable message and the non-camera offer', () => {
    for (const [kind, reason] of [['cameraDenied', 'denied'], ['noCamera', 'no-camera']] as const) {
      for (const offer of [true, false]) {
        const s = gateStep(initialGate(), launch(offer)).state;
        const r = gateStep(s, { kind });
        expect(r.state.phase).toBe('Idle');
        expect(r.effects).toEqual([{ type: 'showUnavailable', reason, offerNonCameraPath: offer }]);
      }
    }
  });

  it('Calibrating: good frame sets holdSince; not good clears it', () => {
    let r = gateStep(calibrating(), good(100));
    expect(r.state).toMatchObject({ phase: 'Calibrating', holdSince: 100 });
    r = gateStep(r.state, bad(200));
    expect(r.state.holdSince).toBeNull();
    expect(r.effects).toEqual([]);
  });

  it('Calibrating: hold boundary. 1 ms short stays, exactly the duration completes with ready', () => {
    const s1 = gateStep(calibrating(), good(0)).state;
    expect(gateStep(s1, good(CALIBRATION_HOLD_DURATION_MS - 1)).state.phase).toBe('Calibrating');
    const r = gateStep(s1, good(CALIBRATION_HOLD_DURATION_MS));
    expect(r.state.phase).toBe('Active');
    expect(r.effects).toEqual([{ type: 'ready' }]);
    expect(pauseStatus(r.state)).toBe('Active');
  });

  it('Calibrating: a tick (stalled stream) restarts the hold', () => {
    const s1 = gateStep(calibrating(), good(0)).state;
    const s2 = gateStep(s1, { kind: 'tick', t: 500 }).state;
    expect(s2.holdSince).toBeNull();
  });

  it('Calibrating: confidence exactly at the threshold counts as good, just below does not', () => {
    const at = { kind: 'frame', t: 0, parts: partsOf(true), confidence: CONFIDENCE_THRESHOLD, normalisable: true } as const;
    expect(gateStep(calibrating(), at).state.holdSince).toBe(0);
    expect(gateStep(calibrating(), { ...at, confidence: CONFIDENCE_THRESHOLD - 0.001 }).state.holdSince).toBeNull();
  });

  it('Active: good frame delivers when normalisable and clears lowSince', () => {
    const lowered = gateStep(active(), bad(5000)).state;
    expect(lowered.lowSince).toBe(5000);
    const r = gateStep(lowered, good(5100));
    expect(r.state.lowSince).toBeNull();
    expect(r.effects).toEqual([{ type: 'deliver', t: 5100 }]);
  });

  it('Active: a good frame that is not normalisable is dropped, not delivered, and does not count as loss', () => {
    const r = gateStep(active(), good(5000, false));
    expect(r.effects).toEqual([]);
    expect(r.state.phase).toBe('Active');
    expect(r.state.lowSince).toBeNull();
  });

  it('Active: first not-good frame sets lowSince and is dropped', () => {
    const r = gateStep(active(), bad(5000));
    expect(r.state).toMatchObject({ phase: 'Active', lowSince: 5000 });
    expect(r.effects).toEqual([]);
  });

  it('Active: debounce boundary. Exactly the window does not pause, 1 ms more does', () => {
    const s = gateStep(active(), bad(5000)).state;
    expect(gateStep(s, bad(5000 + LOSS_DEBOUNCE_WINDOW_MS)).state.phase).toBe('Active');
    const r = gateStep(s, bad(5000 + LOSS_DEBOUNCE_WINDOW_MS + 1));
    expect(r.state.phase).toBe('Paused');
    expect(r.effects).toEqual([{ type: 'pause' }, { type: 'announce', message: PAUSE_MESSAGE }]);
    expect(pauseStatus(r.state)).toBe('Paused');
    expect(r.state.holdSince).toBeNull();
  });

  it('Active: a tick with no frames also reaches Paused', () => {
    const s = gateStep(active(), { kind: 'tick', t: 5000 }).state;
    expect(gateStep(s, { kind: 'tick', t: 5000 + LOSS_DEBOUNCE_WINDOW_MS + 1 }).state.phase).toBe('Paused');
  });

  it('Active: a good frame inside the window resets the debounce', () => {
    const s = run(active(), [bad(5000), good(5200), bad(5250)]).state;
    expect(s).toMatchObject({ phase: 'Active', lowSince: 5250 });
  });

  it('Paused: good frame sets holdSince; not good clears it', () => {
    let r = gateStep(paused(), good(9000));
    expect(r.state).toMatchObject({ phase: 'Paused', holdSince: 9000 });
    r = gateStep(r.state, bad(9100));
    expect(r.state.holdSince).toBeNull();
  });

  it('Paused: resume boundary. 1 ms short stays, exactly the hold resumes with resume effect', () => {
    const s = gateStep(paused(), good(9000)).state;
    expect(gateStep(s, good(9000 + RESUME_HOLD_DURATION_MS - 1)).state.phase).toBe('Paused');
    const r = gateStep(s, good(9000 + RESUME_HOLD_DURATION_MS));
    expect(r.state.phase).toBe('Active');
    expect(r.effects).toEqual([{ type: 'resume' }, { type: 'announce', message: RESUME_MESSAGE }]);
    expect(pauseStatus(r.state)).toBe('Active');
  });

  it('Paused: never delivers, even for good frames', () => {
    const { effects } = run(paused(), [good(9000), good(9100), good(9200)]);
    expect(effects.flat().some((e) => e.type === 'deliver')).toBe(false);
  });

  it('any: leave -> Stopped and stops the camera; Stopped ignores everything after', () => {
    for (const s of [initialGate(), gateStep(initialGate(), launch()).state, calibrating(), active(), paused()]) {
      const r = gateStep(s, { kind: 'leave' });
      expect(r.state.phase).toBe('Stopped');
      expect(r.effects).toEqual([{ type: 'stopCamera' }]);
      expect(gateStep(r.state, good(0)).effects).toEqual([]);
      expect(gateStep(r.state, { kind: 'leave' }).effects).toEqual([]);
    }
  });

  it('ignores inputs that do not apply to the phase', () => {
    expect(gateStep(initialGate(), good(0)).effects).toEqual([]);
    expect(gateStep(gateStep(initialGate(), launch()).state, good(0)).state.phase).toBe('Explaining');
  });
});

describe('4.5 undeclared landmarkers never cause loss', () => {
  it('missing pose and face do not pause an App that only declares hands', () => {
    const required = requiredParts(['hands'], undefined, 'hand');
    expect(required).toEqual(['leftHand', 'rightHand']);
    const start = run(initialGate(), [
      { kind: 'launch', needsTracking: true, required, nonCameraPath: false },
      { kind: 'cameraGranted' },
    ]).state;
    const handsOnly: Parts = { ...partsOf(false, 0), leftHand: { detected: true, confidence: 1 }, rightHand: { detected: true, confidence: 1 } };
    const frame = (t: number): GateInput => ({ kind: 'frame', t, parts: handsOnly, confidence: 1, normalisable: true });
    const a = run(start, [frame(0), frame(CALIBRATION_HOLD_DURATION_MS)]).state;
    expect(a.phase).toBe('Active');
    const long = run(a, Array.from({ length: 100 }, (_, i) => frame(2000 + i * 50)));
    expect(long.state.phase).toBe('Active');
    expect(long.effects.every((e) => e.length === 1 && e[0]?.type === 'deliver')).toBe(true);
  });

  it('a declared part going missing does cause loss', () => {
    const required = requiredParts(['hands'], ['left'], 'hand');
    const start = run(initialGate(), [{ kind: 'launch', needsTracking: true, required, nonCameraPath: false }, { kind: 'cameraGranted' }]).state;
    const lost: Parts = { ...partsOf(true), leftHand: { detected: false, confidence: 0 } };
    const f = (t: number): GateInput => ({ kind: 'frame', t, parts: lost, confidence: 0, normalisable: true });
    expect(run(start, [f(0), f(CALIBRATION_HOLD_DURATION_MS)]).state.phase).toBe('Calibrating');
  });

  it('only the required hand matters: the other hand missing is fine', () => {
    const required = requiredParts(['hands'], ['left'], 'hand');
    const start = run(initialGate(), [{ kind: 'launch', needsTracking: true, required, nonCameraPath: false }, { kind: 'cameraGranted' }]).state;
    const p: Parts = { ...partsOf(false, 0), leftHand: { detected: true, confidence: 1 } };
    const f = (t: number): GateInput => ({ kind: 'frame', t, parts: p, confidence: 1, normalisable: true });
    expect(run(start, [f(0), f(CALIBRATION_HOLD_DURATION_MS)]).state.phase).toBe('Active');
  });
});

// P29
describe('P29 calibration hold resets and no delivery outside Active', () => {
  const frameSpec = fc.record({ dt: fc.integer({ min: 1, max: 400 }), ok: fc.boolean() });

  it('Calibrating completes exactly when a continuous good run spans the hold duration (independent reference)', () => {
    fc.assert(
      fc.property(fc.array(frameSpec, { minLength: 1, maxLength: 60 }), (specs) => {
        let s = calibrating();
        let t = 0;
        let runStart: number | null = null;
        for (const { dt, ok } of specs) {
          t += dt;
          const effects = gateStep(s, ok ? good(t) : bad(t));
          // Reference: a bad frame resets the run; a good frame starts or extends it.
          if (!ok) runStart = null;
          else runStart ??= t;
          const shouldBeReady = ok && t - (runStart as number) >= CALIBRATION_HOLD_DURATION_MS;
          expect(effects.state.phase === 'Active').toBe(shouldBeReady);
          expect(effects.effects.some((e) => e.type === 'deliver')).toBe(false);
          if (shouldBeReady) return true;
          s = effects.state;
        }
        return true;
      }),
    );
  });

  it('a dip below the threshold, however brief, forces a full new hold', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: CALIBRATION_HOLD_DURATION_MS - 1 }), fc.integer({ min: 1, max: 50 }), (dipAt, dipLen) => {
        let s = gateStep(calibrating(), good(0)).state;
        s = gateStep(s, bad(dipAt)).state;
        const resumeAt = dipAt + dipLen;
        s = gateStep(s, good(resumeAt)).state;
        // Within the hold counted from the first good frame after the dip: still Calibrating.
        return gateStep(s, good(resumeAt + CALIBRATION_HOLD_DURATION_MS - 1)).state.phase === 'Calibrating' &&
          gateStep(s, good(resumeAt + CALIBRATION_HOLD_DURATION_MS)).state.phase === 'Active';
      }),
    );
  });

  const anyInput: fc.Arbitrary<GateInput> = fc.oneof(
    fc.constant<GateInput>(launch()),
    fc.constant<GateInput>({ kind: 'launch', needsTracking: false, required: [], nonCameraPath: true }),
    fc.constant<GateInput>({ kind: 'confirmCamera' }),
    fc.constant<GateInput>({ kind: 'cameraGranted' }),
    fc.constant<GateInput>({ kind: 'cameraDenied' }),
    fc.constant<GateInput>({ kind: 'noCamera' }),
    fc.constant<GateInput>({ kind: 'leave' }),
    fc.record({ kind: fc.constant('tick' as const), t: fc.constant(0) }),
    fc.record({
      kind: fc.constant('frame' as const),
      t: fc.constant(0),
      parts: fc.array(fc.record({ detected: fc.boolean(), confidence: fc.double({ min: 0, max: 1, noNaN: true }) }), { minLength: 5, maxLength: 5 }).map(
        (a) => Object.fromEntries(ALL.map((n, i) => [n, a[i]])) as Parts,
      ),
      confidence: fc.double({ min: 0, max: 1, noNaN: true }),
      normalisable: fc.boolean(),
    }),
  );

  it('deliver is produced only by a good, normalisable frame while Active (any input stream)', () => {
    fc.assert(
      fc.property(fc.array(anyInput, { maxLength: 80 }), (inputs) => {
        let s = initialGate();
        let t = 0;
        for (const raw of inputs) {
          t += 37;
          const input: GateInput = raw.kind === 'frame' || raw.kind === 'tick' ? { ...raw, t } : raw;
          const before = s;
          const r = gateStep(s, input);
          const delivered = r.effects.some((e) => e.type === 'deliver');
          if (delivered) {
            if (before.phase !== 'Active' || input.kind !== 'frame' || !input.normalisable) return false;
            if (input.confidence < CONFIDENCE_THRESHOLD) return false;
            if (!before.required.every((n) => input.parts[n].detected)) return false;
          }
          if (before.phase === 'Stopped' && r.state.phase !== 'Stopped') return false;
          s = r.state;
        }
        return true;
      }),
    );
  });

  it('only low-confidence or undetected frames: never delivers, and ends Paused if long enough', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 60 }), (dts) => {
        let s = active();
        let t = 10_000;
        let total = 0;
        for (const dt of dts) {
          t += dt;
          total += dt;
          const r = gateStep(s, bad(t));
          if (r.effects.some((e) => e.type === 'deliver')) return false;
          s = r.state;
        }
        const first = dts[0] as number;
        // lowSince is the first bad frame's time; the span from there to the last frame decides.
        return (total - first > LOSS_DEBOUNCE_WINDOW_MS) === (s.phase === 'Paused');
      }),
    );
  });
});

// ---- hand-overlap-tracking, task 4.6: held parts (requirement 2.3, property P-H4) ----
describe('held parts', () => {
  const heldFrame = (t: number): GateInput => ({
    kind: 'frame', t, confidence: 1, normalisable: true,
    parts: { ...partsOf(true), leftHand: { detected: true, confidence: 1, held: true } },
  });
  const times = fc.array(fc.integer({ min: 1, max: 400 }), { minLength: 1, maxLength: 60 }).map((steps) => {
    let t = 5000;
    return steps.map((dt) => (t += dt));
  });

  it('P-H4: held frames never advance the calibration hold, however long they last', () => {
    fc.assert(
      fc.property(times, (ts) => {
        const r = run(calibrating(), ts.map(heldFrame));
        expect(r.state.phase).toBe('Calibrating');
        expect(r.state.holdSince).toBeNull();
        expect(r.effects.flat().some((e) => e.type === 'ready')).toBe(false);
      }),
    );
  });

  it('P-H4: held frames never advance the resume hold, however long they last', () => {
    fc.assert(
      fc.property(times, (ts) => {
        const r = run(paused(), ts.map(heldFrame));
        expect(r.state.phase).toBe('Paused');
        expect(r.state.holdSince).toBeNull();
        expect(r.effects.flat().some((e) => e.type === 'resume')).toBe(false);
      }),
    );
  });

  it('P-H4: in Calibrating and Paused a held frame behaves exactly like a frame with the part missing', () => {
    const kind = fc.constantFrom('good', 'held', 'bad');
    fc.assert(
      fc.property(fc.array(kind, { minLength: 1, maxLength: 40 }), fc.array(fc.integer({ min: 1, max: 300 }), { minLength: 40, maxLength: 40 }), fc.constantFrom(calibrating, paused), (kinds, dts, start) => {
        let t = 9000;
        const withHeld: GateInput[] = [];
        const withBad: GateInput[] = [];
        kinds.forEach((k, i) => {
          t += dts[i] as number;
          withHeld.push(k === 'good' ? good(t) : k === 'held' ? heldFrame(t) : bad(t));
          withBad.push(k === 'good' ? good(t) : bad(t));
        });
        // Compared step by step while the gate is still in its starting phase: once a run of good frames makes it Active,
        // a held frame is good there (see the test below) and the two runs rightly differ.
        let a = start();
        let b = start();
        const phase = a.phase;
        for (let i = 0; i < withHeld.length && a.phase === phase && b.phase === phase; i++) {
          const ra = gateStep(a, withHeld[i] as GateInput);
          const rb = gateStep(b, withBad[i] as GateInput);
          expect(ra.state).toEqual(rb.state);
          expect(ra.effects).toEqual(rb.effects);
          a = ra.state;
          b = rb.state;
        }
      }),
    );
  });

  it('a held part is good in Active: it delivers the frame and clears the loss timer', () => {
    const lost = run(active(), [bad(2000)]).state;
    expect(lost.lowSince).toBe(2000);
    const r = gateStep(lost, heldFrame(2100));
    expect(r.state.phase).toBe('Active');
    expect(r.state.lowSince).toBeNull();
    expect(r.effects).toEqual([{ type: 'deliver', t: 2100 }]);
  });

  it('in Active, any mix of good and held frames never pauses', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 60 }), times, (heldOrNot, ts) => {
        const inputs = ts.map((t, i) => (heldOrNot[i % heldOrNot.length] ? heldFrame(t) : good(t)));
        const r = run(active(), inputs);
        expect(r.state.phase).toBe('Active');
        expect(r.effects.flat().some((e) => e.type === 'pause')).toBe(false);
      }),
    );
  });
});

// ---- first-run-fixes, tasks 1.3 and 4.1: the gate is told which hands the current item needs ----
const setRequired = (required: readonly RequiredPartName[]): GateInput => ({ kind: 'setRequired', required });
const handsFrame = (t: number, left: boolean, right: boolean): GateInput => ({
  kind: 'frame',
  t,
  parts: { ...partsOf(true), leftHand: { detected: left, confidence: left ? 1 : 0 }, rightHand: { detected: right, confidence: right ? 1 : 0 } },
  // The converter computes the frame confidence from the Required_Parts only, so a missing part that is not required does not lower it; the gate itself checks
  // that every required part is detected.
  confidence: 1,
  normalisable: true,
});
const activeWith = (required: readonly RequiredPartName[]): GateState => {
  const launched = run(initialGate(), [{ kind: 'launch', needsTracking: true, required, nonCameraPath: false }, { kind: 'confirmCamera' }, { kind: 'cameraGranted' }]).state;
  return run(launched, [handsFrame(0, true, true), handsFrame(CALIBRATION_HOLD_DURATION_MS, true, true)]).state;
};

describe('first-run-fixes: per-item required parts in the gate', () => {
  // Reproduction of first-run-fixes 1.5, a normal test since task 4.1.
  it('setRequired replaces the required parts and keeps the phase', () => {
    const s = activeWith(['rightHand']);
    expect(s.phase).toBe('Active');
    const r = gateStep(s, setRequired(['leftHand', 'rightHand']));
    expect(r.state.required).toEqual(['leftHand', 'rightHand']);
    expect(r.state.phase).toBe('Active');
    expect(r.effects).toEqual([]);
  });

  // Reproduction of first-run-fixes 1.5, 1.6 (P-F7), a normal test since task 4.1: a hand the item does not need never pauses, however long it is lost.
  it('P-F7: after setRequired to the left hand only, any loss of the right hand never pauses', () => {
    const run1 = fc.record({ rightDetected: fc.boolean(), frames: fc.integer({ min: 1, max: 30 }), dt: fc.integer({ min: 20, max: 60 }) });
    fc.assert(
      fc.property(fc.array(run1, { minLength: 1, maxLength: 12 }), (runs) => {
        let s = gateStep(activeWith(['rightHand']), setRequired(['leftHand'])).state;
        let t = CALIBRATION_HOLD_DURATION_MS + 1000;
        for (const r of runs) {
          for (let i = 0; i < r.frames; i++) {
            t += r.dt;
            const step = gateStep(s, handsFrame(t, true, r.rightDetected));
            s = step.state;
            expect(step.effects.some((e) => e.type === 'pause')).toBe(false);
            expect(s.phase).toBe('Active');
          }
        }
      }),
    );
  });
});

// ---- first-run-fixes, task 2.2: preservation. These pass today and must pass after every fix. ----
describe('first-run-fixes preservation: the gate and the required parts (clauses 3.2, 3.3)', () => {
  it('a required part lost for longer than the debounce pauses, and the lost frames are never delivered', () => {
    const s0 = activeWith(['rightHand']);
    const t0 = CALIBRATION_HOLD_DURATION_MS + 100;
    const r = run(s0, [handsFrame(t0, true, false), handsFrame(t0 + LOSS_DEBOUNCE_WINDOW_MS, true, false), handsFrame(t0 + LOSS_DEBOUNCE_WINDOW_MS + 1, true, false)]);
    expect(r.state.phase).toBe('Paused');
    expect(r.effects.flat().filter((e) => e.type === 'deliver')).toEqual([]);
    expect(r.effects.flat().filter((e) => e.type === 'pause')).toHaveLength(1);
  });

  it('resume needs RESUME_HOLD_DURATION_MS of real detections, and a held part does not count', () => {
    const p = run(activeWith(['rightHand']), [handsFrame(5000, true, false), handsFrame(5000 + LOSS_DEBOUNCE_WINDOW_MS + 1, true, false)]).state;
    expect(p.phase).toBe('Paused');
    const held: GateInput = { kind: 'frame', t: 6000, parts: { ...partsOf(true), rightHand: { detected: true, confidence: 1, held: true } }, confidence: 1, normalisable: true };
    expect(gateStep(p, held).state.phase).toBe('Paused');
    const early = run(p, [handsFrame(6000, true, true), handsFrame(6000 + RESUME_HOLD_DURATION_MS - 1, true, true)]);
    expect(early.state.phase).toBe('Paused');
    const done = run(p, [handsFrame(6000, true, true), handsFrame(6000 + RESUME_HOLD_DURATION_MS, true, true)]);
    expect(done.state.phase).toBe('Active');
    expect(done.effects.flat().some((e) => e.type === 'resume')).toBe(true);
  });

  it('calibration needs real detections of the required parts for CALIBRATION_HOLD_DURATION_MS', () => {
    const launched = run(initialGate(), [{ kind: 'launch', needsTracking: true, required: ['rightHand'], nonCameraPath: false }, { kind: 'confirmCamera' }, { kind: 'cameraGranted' }]).state;
    expect(run(launched, [handsFrame(0, true, true), handsFrame(CALIBRATION_HOLD_DURATION_MS - 1, true, true)]).state.phase).toBe('Calibrating');
    expect(run(launched, [handsFrame(0, true, false), handsFrame(CALIBRATION_HOLD_DURATION_MS + 10, true, false)]).state.phase).toBe('Calibrating');
    expect(run(launched, [handsFrame(0, true, true), handsFrame(CALIBRATION_HOLD_DURATION_MS, true, true)]).state.phase).toBe('Active');
  });

  it('requiredParts keeps its current rule for any landmarkers, hands, mode and pen hand', () => {
    const landmarkers = fc.subarray(['pose', 'hands', 'face'] as const);
    const hands = fc.option(fc.subarray(['left', 'right'] as const), { nil: undefined });
    fc.assert(
      fc.property(landmarkers, hands, fc.constantFrom('body', 'hand') as fc.Arbitrary<'body' | 'hand'>, fc.option(fc.constantFrom('left', 'right') as fc.Arbitrary<'left' | 'right'>, { nil: undefined }), (lm, rh, mode, pen) => {
        const expected: RequiredPartName[] = [];
        if (lm.includes('pose') && mode === 'body') expected.push('leftShoulder', 'rightShoulder');
        if (lm.includes('face')) expected.push('head');
        if (lm.includes('hands')) {
          const hs = rh ?? ['left', 'right'];
          if (hs.includes('left') || pen === 'left') expected.push('leftHand');
          if (hs.includes('right') || pen === 'right') expected.push('rightHand');
        }
        expect(requiredParts(lm, rh, mode, pen)).toEqual(expected);
      }),
    );
  });
});


// ---- first-run-fixes task 4.1: P-F8 and P-F9 ----
describe('P-F8: a required hand lost past the hold and the debounce pauses, a shorter gap does not', () => {
  const FRAME_MS = 33;
  const lossLimit = HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS;

  /** What the converter gives the gate: the hand is held (still detected) for HAND_HOLD_MS after its last live frame, then missing. */
  function feed(gapMs: number, extra: number): { state: GateState; effects: GateEffect[] } {
    let s = activeWith(['rightHand']);
    let t = CALIBRATION_HOLD_DURATION_MS + 500;
    const lastLive = t;
    s = gateStep(s, handsFrame(t, true, true)).state;
    const effects: GateEffect[] = [];
    for (let at = lastLive + FRAME_MS; at < lastLive + gapMs + extra; at += FRAME_MS) {
      t = at;
      const held = at - lastLive < HAND_HOLD_MS;
      const frame: GateInput = held
        ? { kind: 'frame', t: at, parts: { ...partsOf(true), rightHand: { detected: true, confidence: 1, held: true } }, confidence: 1, normalisable: true }
        : handsFrame(at, true, false);
      const r = gateStep(s, frame);
      s = r.state;
      effects.push(...r.effects);
    }
    return { state: s, effects };
  }

  it('a gap shorter than HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS never pauses', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: lossLimit - FRAME_MS }), (gap) => {
      const r = feed(gap, 0);
      expect(r.state.phase).toBe('Active');
      expect(r.effects.some((e) => e.type === 'pause')).toBe(false);
    }));
  });

  it('a gap longer than the limit, plus one frame, always pauses once, and the pause names only the required hand', () => {
    fc.assert(fc.property(fc.integer({ min: lossLimit + 1, max: lossLimit + 2000 }), (gap) => {
      const r = feed(gap, 2 * FRAME_MS);
      expect(r.state.phase).toBe('Paused');
      expect(r.effects.filter((e) => e.type === 'pause')).toHaveLength(1);
      const lastParts = { ...partsOf(true), leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } };
      expect(lostRequiredParts(r.state.required, lastParts)).toEqual(['rightHand']);
    }));
  });
});

describe('P-F9: setRequired is inert', () => {
  const requiredArb = fc.subarray(ALL, { minLength: 1 });
  const phases = (): [string, GateState][] => [
    ['Explaining', run(initialGate(), [launch()]).state],
    ['Calibrating', calibrating()],
    ['Active', active()],
    ['Paused', paused()],
  ];

  it('keeps the phase, emits no effect, and resets the loss and hold timers', () => {
    fc.assert(fc.property(requiredArb, fc.constantFrom(...phases()), (list, [name, state]) => {
      const r = gateStep(state, setRequired(list));
      expect(r.effects, name).toEqual([]);
      expect(r.state.phase, name).toBe(state.phase);
      expect(r.state.lowSince, name).toBeNull();
      expect(r.state.holdSince, name).toBeNull();
      if (name !== 'Calibrating') expect(r.state.required, name).toEqual(list);
    }));
  });

  it('is ignored with an empty list, in Idle and in Stopped', () => {
    for (const [name, state] of [...phases(), ['Idle', initialGate()] as [string, GateState], ['Stopped', gateStep(active(), { kind: 'leave' }).state] as [string, GateState]]) {
      expect(gateStep(state, setRequired([])), name).toEqual({ state, effects: [] });
    }
    for (const state of [initialGate(), gateStep(active(), { kind: 'leave' }).state]) expect(gateStep(state, setRequired(['head']))).toEqual({ state, effects: [] });
  });

  it('never delivers, pauses or resumes by itself, whatever frame follows only through the new list', () => {
    fc.assert(fc.property(requiredArb, (list) => {
      const r = gateStep(active(), setRequired(list));
      expect(r.effects.map((e) => e.type).filter((t) => ['deliver', 'pause', 'resume'].includes(t))).toEqual([]);
    }));
  });

  it('in Calibrating the old list stays in force until ready, then the new list applies', () => {
    const s0 = run(initialGate(), [{ kind: 'launch', needsTracking: true, required: ['rightHand'], nonCameraPath: false }, { kind: 'confirmCamera' }, { kind: 'cameraGranted' }]).state;
    const s1 = gateStep(s0, setRequired(['leftHand'])).state;
    expect(s1.required).toEqual(['rightHand']);
    // The calibration is judged on the old list: a right hand alone completes it, and the left hand is not asked for.
    const done = run(s1, [handsFrame(0, false, true), handsFrame(CALIBRATION_HOLD_DURATION_MS, false, true)]);
    expect(done.state.phase).toBe('Active');
    expect(done.state.required).toEqual(['leftHand']);
    expect(done.state.pendingRequired).toBeUndefined();
  });

  it('a frame that satisfies the new list keeps the lesson Active and delivers it', () => {
    const s = gateStep(activeWith(['rightHand']), setRequired(['leftHand'])).state;
    const r = gateStep(s, handsFrame(CALIBRATION_HOLD_DURATION_MS + 100, true, false));
    expect(r.state.phase).toBe('Active');
    expect(r.effects).toEqual([{ type: 'deliver', t: CALIBRATION_HOLD_DURATION_MS + 100 }]);
  });
});

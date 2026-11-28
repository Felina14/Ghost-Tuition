import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CALIBRATION_HOLD_DURATION_MS, CONFIDENCE_THRESHOLD, LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import { requiredParts } from '../tracker/confidence';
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

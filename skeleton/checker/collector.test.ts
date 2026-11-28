import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import { frameOf } from '../../tests/sequences';
import { gateStep, initialGate, type GateInput, type GateState } from '../gate/gate';
import type { NormalisedFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { CheckResult, Checker } from '../types/judging';
import { collectorStep, IDLE_COLLECTOR, type CollectorInput, type CollectorState } from './collector';
import { runChecker } from './run';

const cfg = { windowMs: 1000 };
const f = (t: number): NormalisedFrame => frameOf([{ x: t, y: 0, z: 0 }], t);

function feed(inputs: readonly CollectorInput[], start: CollectorState = IDLE_COLLECTOR) {
  let state = start;
  const completes: (readonly NormalisedFrame[])[] = [];
  for (const i of inputs) {
    const r = collectorStep(state, i, cfg);
    state = r.state;
    if (r.complete) completes.push(r.complete);
  }
  return { state, completes };
}

describe('attempt collector', () => {
  it('samples at 20 Hz and completes once after the window', () => {
    const inputs: CollectorInput[] = [{ kind: 'start', t: 0 }];
    for (let t = 0; t <= 1100; t += 10) inputs.push({ kind: 'frame', t, frame: f(t) });
    const { completes, state } = feed(inputs);
    expect(completes).toHaveLength(1);
    const times = (completes[0] as readonly NormalisedFrame[]).map((x) => x.t);
    expect(times[0]).toBe(0);
    expect(times.slice(1).every((t, i) => t - (times[i] as number) >= 50)).toBe(true);
    expect(times.length).toBeGreaterThanOrEqual(20);
    expect(times.length).toBeLessThanOrEqual(21);
    expect(state.phase).toBe('idle');
  });

  it('ignores frames before start', () => {
    expect(feed([{ kind: 'frame', t: 0, frame: f(0) }]).state).toEqual(IDLE_COLLECTOR);
  });

  it('pause clears the buffer, frames while paused are ignored, resume restarts the attempt', () => {
    const { state, completes } = feed([
      { kind: 'start', t: 0 },
      { kind: 'frame', t: 0, frame: f(0) },
      { kind: 'frame', t: 60, frame: f(60) },
      { kind: 'pause' },
      { kind: 'frame', t: 2000, frame: f(2000) },
    ]);
    expect(completes).toHaveLength(0);
    expect(state).toMatchObject({ phase: 'paused', frames: [] });
    const resumed = feed([{ kind: 'resume', t: 3000 }, { kind: 'frame', t: 3000, frame: f(3000) }], state);
    expect(resumed.state).toMatchObject({ phase: 'collecting', startedAt: 3000 });
    expect(resumed.state.frames).toHaveLength(1);
  });

  it('resume without a preceding pause does nothing', () => {
    expect(feed([{ kind: 'resume', t: 5 }]).state).toEqual(IDLE_COLLECTOR);
  });
});

// P1
describe('P1 tracking loss and low confidence never yield correct or mistake', () => {
  const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
  const parts = (detected: boolean): Record<RequiredPartName, PartStatus> =>
    Object.fromEntries(ALL.map((n) => [n, { detected, confidence: detected ? 1 : 0 }])) as Record<RequiredPartName, PartStatus>;
  const alwaysCorrect: Checker<null> = { check: (): CheckResult => ({ status: 'correct' }) };

  /** Pushes a stream through gate, collector and runChecker. Returns every Check_Result produced. */
  function pipeline(gate: GateState, inputs: readonly GateInput[]): CheckResult[] {
    const results: CheckResult[] = [];
    let g = gate;
    const first = inputs[0];
    let c = collectorStep(IDLE_COLLECTOR, { kind: 'start', t: first && first.kind === 'frame' ? first.t : 0 }, cfg).state;
    for (const input of inputs) {
      const r = gateStep(g, input);
      g = r.state;
      for (const e of r.effects) {
        let out;
        if (e.type === 'deliver' && input.kind === 'frame') out = collectorStep(c, { kind: 'frame', t: e.t, frame: f(e.t) }, cfg);
        else if (e.type === 'pause') out = collectorStep(c, { kind: 'pause' }, cfg);
        else if (e.type === 'resume') out = collectorStep(c, { kind: 'resume', t: input.kind === 'frame' ? input.t : 0 }, cfg);
        else continue;
        c = out.state;
        if (out.complete) results.push(runChecker('always-correct', alwaysCorrect, out.complete, null));
      }
    }
    return results;
  }

  const activeGate = (): GateState => {
    let s = initialGate();
    for (const i of [
      { kind: 'launch', needsTracking: true, required: ALL, nonCameraPath: false },
      { kind: 'cameraGranted' },
      { kind: 'frame', t: 0, parts: parts(true), confidence: 1, normalisable: true },
      { kind: 'frame', t: 1000, parts: parts(true), confidence: 1, normalisable: true },
    ] as const) s = gateStep(s, i).state;
    return s;
  };
  const pausedGate = (): GateState =>
    [
      { kind: 'frame', t: 2000, parts: parts(false), confidence: 0, normalisable: true },
      { kind: 'frame', t: 2000 + LOSS_DEBOUNCE_WINDOW_MS + 1, parts: parts(false), confidence: 0, normalisable: true },
    ].reduce((s, i) => gateStep(s, i as GateInput).state, activeGate());

  const dt = fc.integer({ min: 1, max: 200 });

  it('Active gate, stream of low-confidence, undetected and non-normalisable frames: no results', () => {
    const kind = fc.constantFrom('low', 'undetected', 'nonNormalisable');
    fc.assert(
      fc.property(fc.array(fc.tuple(kind, dt), { maxLength: 80 }), (stream) => {
        let t = 3000;
        const inputs: GateInput[] = stream.map(([k, d]) => {
          t += d;
          if (k === 'low') return { kind: 'frame', t, parts: parts(true), confidence: 0.49, normalisable: true };
          if (k === 'undetected') return { kind: 'frame', t, parts: parts(false), confidence: 0, normalisable: true };
          return { kind: 'frame', t, parts: parts(true), confidence: 1, normalisable: false };
        });
        return pipeline(activeGate(), inputs).every((r) => r.status !== 'correct' && r.status !== 'mistake');
      }),
    );
  });

  it('Paused gate: good frames that never reach the resume hold produce no results', () => {
    const kind = fc.constantFrom('low', 'undetected', 'goodThenBad');
    fc.assert(
      fc.property(fc.array(fc.tuple(kind, dt), { maxLength: 60 }), (stream) => {
        let t = 5000;
        const inputs: GateInput[] = [];
        for (const [k, d] of stream) {
          t += d;
          if (k === 'low') inputs.push({ kind: 'frame', t, parts: parts(true), confidence: 0.2, normalisable: true });
          else if (k === 'undetected') inputs.push({ kind: 'frame', t, parts: parts(false), confidence: 0, normalisable: true });
          else {
            inputs.push({ kind: 'frame', t, parts: parts(true), confidence: 1, normalisable: true });
            inputs.push({ kind: 'frame', t: t + RESUME_HOLD_DURATION_MS - 1, parts: parts(false), confidence: 0, normalisable: true });
            t += RESUME_HOLD_DURATION_MS - 1;
          }
        }
        return pipeline(pausedGate(), inputs).every((r) => r.status !== 'correct' && r.status !== 'mistake');
      }),
    );
  });

  it('control: good, delivered frames do reach the checker', () => {
    const inputs: GateInput[] = [];
    for (let t = 3000; t <= 4200; t += 50) inputs.push({ kind: 'frame', t, parts: parts(true), confidence: 1, normalisable: true });
    expect(pipeline(activeGate(), inputs)).toEqual([{ status: 'correct' }]);
  });

  it('control: a loss in the middle of a window restarts the attempt, so a short tail never completes', () => {
    const inputs: GateInput[] = [];
    for (let t = 3000; t <= 3400; t += 50) inputs.push({ kind: 'frame', t, parts: parts(true), confidence: 1, normalisable: true });
    inputs.push({ kind: 'frame', t: 3450, parts: parts(false), confidence: 0, normalisable: true });
    inputs.push({ kind: 'frame', t: 3450 + LOSS_DEBOUNCE_WINDOW_MS + 1, parts: parts(false), confidence: 0, normalisable: true });
    expect(pipeline(activeGate(), inputs)).toEqual([]);
  });
});

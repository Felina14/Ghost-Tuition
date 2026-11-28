import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PartStatus, RequiredPartName } from '../types/frame';
import { gateStep, initialGate, initialGateFor, pauseStatus, type GateEffect, type GateInput, type GateState } from './gate';

const names: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (detected: boolean): Readonly<Record<RequiredPartName, PartStatus>> =>
  Object.fromEntries(names.map((n) => [n, { detected, confidence: detected ? 1 : 0 }])) as Record<RequiredPartName, PartStatus>;

const inputArb: fc.Arbitrary<GateInput> = fc.oneof(
  fc.record({ kind: fc.constant('launch' as const), needsTracking: fc.boolean(), required: fc.subarray(names), nonCameraPath: fc.boolean() }),
  fc.constant<GateInput>({ kind: 'confirmCamera' }),
  fc.constant<GateInput>({ kind: 'cameraGranted' }),
  fc.constant<GateInput>({ kind: 'cameraDenied' }),
  fc.constant<GateInput>({ kind: 'noCamera' }),
  fc.record({ kind: fc.constant('frame' as const), t: fc.nat(100000), parts: fc.boolean().map(parts), confidence: fc.double({ min: 0, max: 1, noNaN: true }), normalisable: fc.boolean() }),
  fc.record({ kind: fc.constant('tick' as const), t: fc.nat(100000) }),
);

const FORBIDDEN: GateEffect['type'][] = ['showExplanation', 'requestPermission', 'startTracker', 'showUnavailable', 'deliver', 'ready', 'pause', 'resume', 'announce', 'stopCamera'];

describe('P53 cameraless gate', () => {
  it('an empty landmarkers list gives an Active gate that never calibrates, pauses or starts the tracker', () => {
    fc.assert(
      fc.property(fc.array(inputArb, { maxLength: 80 }), (inputs) => {
        let state: GateState = initialGateFor([]);
        expect(state.phase).toBe('Active');
        for (const input of inputs) {
          const r = gateStep(state, input);
          state = r.state;
          expect(['Explaining', 'Calibrating', 'Paused']).not.toContain(state.phase);
          expect(state.phase).toBe('Active');
          expect(pauseStatus(state)).toBe('Active');
          for (const e of r.effects) expect(FORBIDDEN).not.toContain(e.type);
        }
      }),
    );
  });

  it('time passing with no camera frames never pauses the lesson', () => {
    let state = initialGateFor([]);
    for (let t = 0; t <= 600_000; t += 100) state = gateStep(state, { kind: 'tick', t }).state;
    expect(state.phase).toBe('Active');
  });

  it('leaving stops the gate without a camera effect, and it stays stopped', () => {
    const r = gateStep(initialGateFor([]), { kind: 'leave' });
    expect(r.state.phase).toBe('Stopped');
    expect(r.effects).toEqual([]);
    expect(gateStep(r.state, { kind: 'launch', needsTracking: true, required: [], nonCameraPath: false }).state.phase).toBe('Stopped');
  });

  it('any non-empty landmarkers list gives the ordinary gate, which still needs a launch, camera and calibration', () => {
    for (const lm of [['pose'], ['hands'], ['face'], ['pose', 'hands', 'face']] as const) {
      expect(initialGateFor(lm)).toEqual(initialGate());
      expect(initialGateFor(lm).cameraless).toBeUndefined();
    }
  });
});

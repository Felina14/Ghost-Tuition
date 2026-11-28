import { describe, expect, it } from 'vitest';
import { benchReport, createBenchRecorder, formatBenchReport, isBenchMode } from './bench';
import { BENCH_DURATION_MS } from '../constants';
import { requiredParts } from './confidence';
import { calibrationPrompt, calibrationRows, describeRequiredParts, EXPLANATION, unavailableView } from './ui';
import type { PartStatus, RequiredPartName } from '../types/frame';

const parts = (d: Partial<Record<RequiredPartName, boolean>>): Record<RequiredPartName, PartStatus> => ({
  leftShoulder: { detected: d.leftShoulder ?? false, confidence: 1 },
  rightShoulder: { detected: d.rightShoulder ?? false, confidence: 1 },
  head: { detected: d.head ?? false, confidence: 1 },
  leftHand: { detected: d.leftHand ?? false, confidence: 1 },
  rightHand: { detected: d.rightHand ?? false, confidence: 1 },
});

describe('permission screens', () => {
  it('the explanation says why the camera is needed and that video stays in the browser', () => {
    expect(EXPLANATION.body).toMatch(/camera/i);
    expect(EXPLANATION.body).toMatch(/stays in your browser/i);
    expect(EXPLANATION.confirmLabel.length).toBeGreaterThan(0);
  });
  it('denied and no-camera messages differ, and offer the non-camera path only where the App has one', () => {
    const denied = unavailableView('denied', false);
    const none = unavailableView('no-camera', true);
    expect(denied.title).toMatch(/unavailable/i);
    expect(none.title).toMatch(/no camera/i);
    expect(denied.nonCameraLabel).toBeUndefined();
    expect(none.nonCameraLabel).toMatch(/without the camera/i);
    expect(unavailableView('denied', true).nonCameraLabel).toBeDefined();
  });
});

describe('calibration view', () => {
  it('names the Required_Parts in the prompt', () => {
    expect(calibrationPrompt(requiredParts(['face', 'hands'], undefined, 'hand'))).toBe('Stand so your head and hands are visible.');
    expect(calibrationPrompt(requiredParts(['pose', 'face', 'hands'], undefined, 'body'))).toBe('Stand so your shoulders, head and hands are visible.');
    expect(calibrationPrompt(['head'])).toBe('Stand so your head is visible.');
    expect(calibrationPrompt(['rightHand'])).toBe('Stand so your right hand is visible.');
    expect(calibrationPrompt([])).toBe('Get ready.');
    expect(describeRequiredParts(['leftShoulder'])).toBe('your left shoulder');
  });
  it('lists only the required parts, each with an icon and a text as well as the state', () => {
    const required = requiredParts(['hands'], ['left'], 'hand');
    const rows = calibrationRows(required, parts({ leftHand: true, head: true }));
    expect(rows).toEqual([{ part: 'leftHand', label: 'Left hand', detected: true, icon: '✓', text: 'Detected' }]);
    const missing = calibrationRows(requiredParts(['pose', 'face'], undefined, 'body'), parts({ head: true, leftShoulder: true }));
    expect(missing.map((r) => `${r.icon} ${r.label} ${r.text}`)).toEqual(['✓ Left shoulder Detected', '✗ Right shoulder Not detected', '✓ Head Detected']);
  });
  it('omits parts of undeclared landmarkers (no head row without face, no hand rows without hands, no shoulders without pose)', () => {
    const rows = calibrationRows(requiredParts(['pose'], undefined, 'body'), parts({}));
    expect(rows.map((r) => r.part)).toEqual(['leftShoulder', 'rightShoulder']);
  });
});

describe('benchmark helpers', () => {
  it('?bench=1 turns benchmark mode on', () => {
    expect(isBenchMode('?bench=1')).toBe(true);
    expect(isBenchMode('?a=1&bench=1')).toBe(true);
    expect(isBenchMode('?bench=0')).toBe(false);
    expect(isBenchMode('')).toBe(false);
  });
  const steady = (hz: number, ms: number): number[] => Array.from({ length: Math.floor((ms / 1000) * hz) + 1 }, (_, i) => (i * 1000) / hz);
  it('passes a full 60-second run at 30 fps and fails a slow or short one', () => {
    expect(benchReport(steady(30, BENCH_DURATION_MS)).pass).toBe(true);
    expect(benchReport(steady(15, BENCH_DURATION_MS)).pass).toBe(false);
    expect(benchReport(steady(30, 10_000)).pass).toBe(false);
    expect(benchReport([]).minFps).toBeNull();
  });
  it('the recorder is done after the benchmark duration and the report is readable', () => {
    const r = createBenchRecorder();
    for (const t of steady(30, BENCH_DURATION_MS - 1000)) r.record(t);
    expect(r.done()).toBe(false);
    for (const t of steady(30, BENCH_DURATION_MS).slice(-31)) r.record(t);
    expect(r.done()).toBe(true);
    expect(formatBenchReport(r.report())).toMatch(/Result: PASS/);
  });
});

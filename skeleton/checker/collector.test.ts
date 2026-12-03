import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { frameOf } from '../../tests/sequences';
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
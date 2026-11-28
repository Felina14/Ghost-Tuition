import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FPS_DEGRADE_HOLD_MS, FPS_DEGRADE_THRESHOLD, FPS_WINDOW_MS } from '../constants';
import { countInWindow, currentFps, EMPTY_METER, INITIAL_LADDER, ladderStep, minFpsOverRun, recordFrame, type FpsMeter, type LadderState } from './fps';

const steady = (hz: number, ms: number, start = 0): number[] => Array.from({ length: Math.floor((ms / 1000) * hz) + 1 }, (_, i) => start + (i * 1000) / hz);

describe('minFpsOverRun', () => {
  it('is null for a run shorter than one window', () => {
    expect(minFpsOverRun([])).toBeNull();
    expect(minFpsOverRun(steady(30, 4000))).toBeNull();
  });
  it('a steady 30 fps run reports about 30', () => {
    const r = minFpsOverRun(steady(30, 60_000)) as number;
    expect(r).toBeGreaterThanOrEqual(29);
    expect(r).toBeLessThanOrEqual(30);
  });
  it('finds the slowest window, not the average', () => {
    // 30 fps, except a 5-second hole in the middle with 10 fps.
    const ts = [...steady(30, 20_000), ...steady(10, 5000, 20_033).slice(0, -1), ...steady(30, 20_000, 25_033)];
    expect(minFpsOverRun(ts) as number).toBeLessThanOrEqual(11);
  });
  it('catches a stall: a gap longer than the window gives 0 fps', () => {
    const ts = [...steady(30, 6000), ...steady(30, 6000, 12_000)];
    expect(minFpsOverRun(ts)).toBe(0);
  });
  it('matches a brute-force minimum over fine-grained window ends', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 5, max: 400 }), { minLength: 20, maxLength: 200 }), (gaps) => {
        let t = 0;
        const ts = gaps.map((g) => (t += g));
        const fast = minFpsOverRun(ts, 1000);
        if (fast === null) return ts[ts.length - 1]! < ts[0]! + 1000;
        let brute = Infinity;
        for (let e = ts[0]! + 1000; e <= ts[ts.length - 1]!; e += 0.5) brute = Math.min(brute, countInWindow(ts, e, 1000));
        // The fast result is the true minimum, so it can only be lower than or equal to a sampled minimum.
        return fast <= brute + 1e-9 && fast >= brute - 2;
      }),
    );
  });
});

describe('rolling meter', () => {
  const feed = (ts: number[]): FpsMeter => ts.reduce((m, t) => recordFrame(m, t), EMPTY_METER);
  it('reports null until a full window has been seen', () => {
    const m = feed(steady(30, FPS_WINDOW_MS - 100));
    expect(currentFps(m, FPS_WINDOW_MS - 100)).toBeNull();
  });
  it('reports the rate over the last window afterwards', () => {
    const m = feed(steady(25, 8000));
    expect(currentFps(m, 8000)).toBeCloseTo(25, 0);
  });
  it('forgets frames older than the window', () => {
    const m = feed([...steady(30, 6000), ...steady(5, 6000, 6100)]);
    expect(m.recent.every((t) => t > m.recent[m.recent.length - 1]! - FPS_WINDOW_MS)).toBe(true);
    expect(currentFps(m, 12_100)).toBeLessThan(10);
  });
});

describe('degradation ladder', () => {
  const low = FPS_DEGRADE_THRESHOLD - 1;
  const run = (s: LadderState, steps: [number, number | null][], face = true) => {
    const actions = [];
    for (const [t, fps] of steps) {
      const r = ladderStep(s, t, fps, face);
      s = r.state;
      if (r.action) actions.push(r.action);
    }
    return { s, actions };
  };

  it('does nothing while the rate is at or above the threshold', () => {
    expect(run(INITIAL_LADDER, [[0, FPS_DEGRADE_THRESHOLD], [10_000, 30]]).actions).toEqual([]);
  });
  it('steps down only after the rate stays below the threshold for the hold time', () => {
    expect(run(INITIAL_LADDER, [[0, low], [FPS_DEGRADE_HOLD_MS - 1, low]]).actions).toEqual([]);
    const r = run(INITIAL_LADDER, [[0, low], [FPS_DEGRADE_HOLD_MS, low]]);
    expect(r.actions).toEqual([{ type: 'reduce-resolution', width: 480, height: 360 }]);
    expect(r.s.rung).toBe(1);
  });
  it('a recovery inside the hold time restarts the count', () => {
    const r = run(INITIAL_LADDER, [[0, low], [1500, FPS_DEGRADE_THRESHOLD], [2000, low], [3999, low]]);
    expect(r.actions).toEqual([]);
    expect(r.s.belowSince).toBe(2000); // the dip restarted at 2000, not at 0
    expect(run(r.s, [[3999 + 1, low]]).actions).toHaveLength(1); // 2000 ms after the restarted dip
  });
  it('null (no data yet) ends a dip', () => {
    expect(run(INITIAL_LADDER, [[0, low], [1000, null], [2500, low], [3000, low]]).s.belowSince).toBe(2500);
  });
  it('second rung is the face stride, and only when face is declared', () => {
    const steps: [number, number][] = [[0, low], [2000, low], [2001, low], [4001, low], [6000, low], [9000, low]];
    const withFace = run(INITIAL_LADDER, steps, true);
    expect(withFace.actions.map((a) => a.type)).toEqual(['reduce-resolution', 'face-every-second-frame']);
    expect(withFace.s.rung).toBe(2);
    const noFace = run(INITIAL_LADDER, steps, false);
    expect(noFace.actions.map((a) => a.type)).toEqual(['reduce-resolution']);
    expect(noFace.s.rung).toBe(1);
  });
  it('never steps back up, whatever the rate does', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 1, max: 3000 }), fc.option(fc.integer({ min: 0, max: 40 }), { nil: null })), { maxLength: 100 }), fc.boolean(), (steps, face) => {
        let s = INITIAL_LADDER;
        let t = 0;
        let rung = 0;
        for (const [dt, fps] of steps) {
          t += dt;
          s = ladderStep(s, t, fps, face).state;
          if (s.rung < rung) return false;
          rung = s.rung;
        }
        return rung <= (face ? 2 : 1);
      }),
    );
  });
});

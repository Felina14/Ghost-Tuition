import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEMO_SPEED_MAX, DEMO_SPEED_MIN, DEMO_STEP_MS, DEMO_STROKE_PX_PER_S } from '../constants';
import { controlsModel } from '../player/controls';
import { createDemoPlayer, stepDurationMs } from './player';
import type { DemoStep } from './model';

// first-run-fixes 5.3: the player of a generated demonstration, with a fake clock.

const text = (n: number): DemoStep[] => Array.from({ length: n }, (_, i) => ({ caption: `step ${i + 1}` }));
const clock = () => {
  let t = 0;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
};
const make = (n: number, over: { reducedMotion?: boolean } = {}) => {
  const c = clock();
  const seen: number[] = [];
  const p = createDemoPlayer(text(n), { clock: c, reducedMotion: over.reducedMotion ?? false, onStep: (_s, i) => void seen.push(i) });
  return { p, c, seen };
};

describe('createDemoPlayer', () => {
  it('starts stopped on step 0 and counts steps', () => {
    const { p } = make(3);
    expect([p.state(), p.frameIndex(), p.frameCount(), p.unit, p.speed()]).toEqual(['Stopped', 0, 3, 'step', 1]);
    expect(p.progress()).toBe(1);
    expect(controlsModel(p.state(), p.frameIndex(), p.frameCount(), p.speed(), p.unit).status).toBe('Step 1 of 3, stopped');
  });

  it('plays once: each step lasts DEMO_STEP_MS at normal speed, then it ends on the last step and stays there', () => {
    const { p, c, seen } = make(3);
    expect(p.autoplay()).toBe(true);
    p.tick();
    expect(p.state()).toBe('Playing');
    c.advance(DEMO_STEP_MS - 1);
    p.tick();
    expect(p.frameIndex()).toBe(0);
    c.advance(1);
    p.tick();
    expect(p.frameIndex()).toBe(1);
    c.advance(DEMO_STEP_MS * 5);
    p.tick();
    expect([p.state(), p.frameIndex(), p.progress()]).toEqual(['Ended', 2, 1]);
    expect(seen).toEqual([1, 2]);
    c.advance(10_000);
    p.tick();
    expect([p.state(), p.frameIndex()]).toEqual(['Ended', 2]); // no loop
  });

  it('speed scales the time of a step, and is held within the playback range', () => {
    const { p, c } = make(3);
    p.setSpeed(0.5);
    p.play();
    c.advance(DEMO_STEP_MS);
    p.tick();
    expect(p.frameIndex()).toBe(0); // half speed: a step takes twice as long
    c.advance(DEMO_STEP_MS);
    p.tick();
    expect(p.frameIndex()).toBe(1);
    p.setSpeed(100);
    expect(p.speed()).toBe(DEMO_SPEED_MAX);
    p.setSpeed(0);
    expect(p.speed()).toBe(DEMO_SPEED_MIN);
    p.setSpeed(Number.NaN);
    expect(p.speed()).toBe(DEMO_SPEED_MIN);
  });

  it('pause holds the step, resume carries on from it, and the time paused does not count', () => {
    const { p, c } = make(3);
    p.play();
    c.advance(DEMO_STEP_MS + 100);
    p.tick();
    p.pause();
    c.advance(60_000);
    p.tick();
    expect([p.state(), p.frameIndex()]).toEqual(['PausedPlayback', 1]);
    p.resume();
    c.advance(DEMO_STEP_MS - 100);
    p.tick();
    expect(p.frameIndex()).toBe(2);
  });

  it('step and seek move at once, pause playback, and are clamped to the first and last step', () => {
    const { p } = make(3);
    p.step(1);
    expect([p.frameIndex(), p.state()]).toEqual([1, 'PausedPlayback']);
    p.step(10);
    expect(p.frameIndex()).toBe(2);
    p.step(-10);
    expect(p.frameIndex()).toBe(0);
    p.seek(Number.NaN);
    expect(p.frameIndex()).toBe(0);
  });

  it('restart and play after the end begin again from step 0', () => {
    const { p, c } = make(2);
    p.play();
    c.advance(DEMO_STEP_MS * 10);
    p.tick();
    expect(p.state()).toBe('Ended');
    p.play();
    expect([p.state(), p.frameIndex()]).toEqual(['Playing', 0]);
    c.advance(DEMO_STEP_MS);
    p.tick();
    p.restart();
    expect([p.state(), p.frameIndex()]).toEqual(['Playing', 0]);
  });

  it('reduced motion: nothing starts by itself, and the steps are shown whole (progress 1)', () => {
    const { p } = make(3, { reducedMotion: true });
    expect(p.autoplayAllowed).toBe(false);
    expect(p.autoplay()).toBe(false);
    expect([p.state(), p.progress()]).toEqual(['Stopped', 1]);
    p.step(1);
    expect([p.frameIndex(), p.progress()]).toEqual([1, 1]);
  });

  it('tells its listeners when the step, the state or the speed changes, and not otherwise', () => {
    const { p, c } = make(2);
    let n = 0;
    const off = p.subscribe(() => void n++);
    p.tick();
    expect(n).toBe(0);
    p.play();
    expect(n).toBe(1);
    c.advance(DEMO_STEP_MS);
    p.tick();
    expect(n).toBe(2);
    off();
    p.setSpeed(2);
    expect(n).toBe(2);
  });

  it('has no steps without failing', () => {
    const { p } = make(0);
    p.play();
    p.step(1);
    p.tick();
    expect([p.frameCount(), p.frameIndex(), p.current()]).toEqual([0, 0, null]);
    expect(controlsModel(p.state(), 0, 0, 1, 'step').status).toBe('No steps');
  });

  it('a step that draws strokes lasts at least as long as its strokes take at DEMO_STROKE_PX_PER_S', () => {
    const long = { caption: 'draw', visual: { kind: 'strokes' as const, drawn: 1, strokes: [{ points: [[0, 0], [1, 0]] as [number, number][] }, { points: [[0, 0], [1, 0]] as [number, number][] }, { points: [[0, 0], [1, 0]] as [number, number][] }] } };
    expect(stepDurationMs(long)).toBeCloseTo((3 / DEMO_STROKE_PX_PER_S) * 1000, 3);
    const short = { ...long, visual: { ...long.visual, strokes: [{ points: [[0, 0], [0.1, 0]] as [number, number][] }] } };
    expect(stepDurationMs(short)).toBe(DEMO_STEP_MS);
    expect(stepDurationMs({ caption: 'text' })).toBe(DEMO_STEP_MS);
  });
});

describe('property: the step index never exceeds the last step and never moves backwards while playing', () => {
  it('for any steps, speeds and time slices', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.array(fc.record({ speed: fc.double({ min: 0.1, max: 3, noNaN: true }), ms: fc.integer({ min: 0, max: 4000 }) }), { minLength: 1, maxLength: 30 }), (n, slices) => {
        const { p, c } = make(n);
        p.play();
        let last = p.frameIndex();
        for (const s of slices) {
          p.setSpeed(s.speed);
          c.advance(s.ms);
          p.tick();
          expect(p.frameIndex()).toBeLessThanOrEqual(n - 1);
          expect(p.frameIndex()).toBeGreaterThanOrEqual(last);
          expect(p.progress()).toBeGreaterThanOrEqual(0);
          expect(p.progress()).toBeLessThanOrEqual(1);
          last = p.frameIndex();
        }
      }),
    );
  });
});

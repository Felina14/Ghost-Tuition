// The player of a generated demonstration (first-run-fixes 5.3). It has the control surface of the recording Player (`DemoControls`), so the same demonstration controls
// drive it, and it counts steps instead of frames. It plays once and stops. Pure apart from the injected clock: no DOM, nothing judged.
import type { Clock } from '../clock';
import { DEMO_SPEED_MAX, DEMO_SPEED_MIN, DEMO_STEP_MS, DEMO_STROKE_PX_PER_S } from '../constants';
import type { DemoControls, PlayerState } from '../player/player';
import { buildGuide } from '../strokes/guide';
import type { DemoStep } from './model';

export interface DemoPlayerOptions {
  readonly clock: Clock;
  /** Reduced_Motion: nothing starts by itself, and every step is shown static; the step controls are the main way to move. */
  readonly reducedMotion: boolean;
  /** Called with the step to show and its index whenever the shown step changes. */
  readonly onStep?: (step: DemoStep, index: number) => void;
  /** Called once each time playback reaches the end. */
  readonly onComplete?: () => void;
}

export interface DemoPlayer extends DemoControls {
  readonly unit: 'step';
  /** How far through the current step playback is, 0 to 1. It is 1 whenever the demonstration is not playing, so a paused or stepped-to step is shown whole. */
  progress(): number;
  /** The step being shown. */
  current(): DemoStep | null;
}

/** How long a step lasts at normal speed, in milliseconds: `DEMO_STEP_MS`, or longer when the step draws strokes (their length at `DEMO_STROKE_PX_PER_S`). */
export function stepDurationMs(step: DemoStep): number {
  if (step.visual?.kind !== 'strokes') return DEMO_STEP_MS;
  const length = buildGuide({ strokes: step.visual.strokes }).strokes.reduce((sum, s) => sum + s.length, 0);
  const drawMs = (length / DEMO_STROKE_PX_PER_S) * 1000;
  return Math.max(DEMO_STEP_MS, Number.isFinite(drawMs) ? drawMs : DEMO_STEP_MS);
}

export function createDemoPlayer(steps: readonly DemoStep[], opts: DemoPlayerOptions): DemoPlayer {
  const n = steps.length;
  const durations = steps.map(stepDurationMs);
  const starts: number[] = [];
  let total = 0;
  for (const d of durations) {
    starts.push(total);
    total += d;
  }
  let state: PlayerState = 'Stopped';
  let position = 0; // content milliseconds from the start, 0..total
  let speed = 1;
  let lastAt = opts.clock.now();
  let shown = 0;
  let completedThisRun = false;
  const listeners = new Set<() => void>();

  const indexAt = (pos: number): number => {
    if (n === 0) return 0;
    if (pos >= total) return n - 1;
    let i = 0;
    for (let k = 0; k < n; k++) if ((starts[k] as number) <= pos) i = k;
    return i;
  };
  const notify = (): void => listeners.forEach((l) => l());
  const sync = (): void => {
    const i = indexAt(position);
    if (i !== shown) {
      shown = i;
      const step = steps[i];
      if (step) opts.onStep?.(step, i);
    }
  };
  const advance = (now: number): void => {
    if (state === 'Playing') {
      position = Math.min(total, position + Math.max(0, now - lastAt) * speed);
      if (position >= total) {
        state = 'Ended';
        if (!completedThisRun) {
          completedThisRun = true;
          opts.onComplete?.();
        }
      }
    }
    lastAt = Math.max(lastAt, now);
    sync();
  };
  const signature = (): string => `${state}|${shown}|${speed}`;
  const run = (change: () => void): void => {
    const before = signature();
    change();
    if (signature() !== before) notify();
  };
  const begin = (now: number): void => {
    position = 0;
    completedThisRun = false;
    lastAt = now;
    state = n === 0 ? 'Ended' : 'Playing';
    sync();
  };

  const player: DemoPlayer = {
    unit: 'step',
    state: () => state,
    frameIndex: () => shown,
    frameCount: () => n,
    speed: () => speed,
    autoplayAllowed: !opts.reducedMotion,
    autoplay() {
      if (opts.reducedMotion) return false;
      player.play();
      return true;
    },
    play: () =>
      run(() => {
        const now = opts.clock.now();
        advance(now);
        if (state === 'Stopped' || state === 'Ended') begin(now);
        else if (state === 'PausedPlayback') {
          state = 'Playing';
          lastAt = now;
        }
      }),
    pause: () =>
      run(() => {
        advance(opts.clock.now());
        if (state === 'Playing') state = 'PausedPlayback';
      }),
    resume: () =>
      run(() => {
        const now = opts.clock.now();
        advance(now);
        if (state === 'PausedPlayback') {
          state = 'Playing';
          lastAt = now;
        }
      }),
    restart: () => run(() => begin(opts.clock.now())),
    seek: (i) =>
      run(() => {
        if (n === 0 || !Number.isFinite(i)) return;
        advance(opts.clock.now());
        const target = Math.max(0, Math.min(Math.trunc(i), n - 1));
        position = starts[target] as number;
        state = 'PausedPlayback';
        sync();
      }),
    step: (delta) => player.seek(shown + Math.trunc(delta)),
    setSpeed: (s) =>
      run(() => {
        if (!Number.isFinite(s)) return;
        advance(opts.clock.now()); // time so far counts at the old speed
        speed = Math.max(DEMO_SPEED_MIN, Math.min(s, DEMO_SPEED_MAX));
      }),
    tick: () => run(() => advance(opts.clock.now())),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    progress() {
      if (state !== 'Playing' || n === 0) return 1;
      const d = durations[shown] as number;
      return d <= 0 ? 1 : Math.max(0, Math.min(1, (position - (starts[shown] as number)) / d));
    },
    current: () => steps[shown] ?? null,
  };
  return player;
}

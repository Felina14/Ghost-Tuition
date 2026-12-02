import { HOME_FPS_FLOOR, HOME_FPS_WINDOW_MS } from '../constants';
import type { MotionGate } from './motionGate';
import type { Point } from './parallax';

export interface HomeLoopDeps {
  /** Schedules one frame. The callback gets the frame's time in ms on the same clock as `now`. */
  readonly raf: (cb: (t: number) => void) => number;
  readonly caf: (id: number) => void;
  /** The clock in ms. */
  readonly now: () => number;
  readonly gate: Pick<MotionGate, 'allowed' | 'subscribe'>;
  /** Called once per frame with the time since the previous frame and the last pointer (null when there is none). */
  readonly onFrame: (dtMs: number, pointer: Point | null) => void;
  /** Called when the frame rate stayed under `HOME_FPS_FLOOR` for `HOME_FPS_WINDOW_MS`. */
  readonly onSlow: () => void;
}

export interface HomeLoop {
  /** Starts the loop. It runs only while the gate allows, and resumes by itself when the gate allows again. */
  start(): void;
  /** Stops it for good. */
  stop(): void;
  /** The last pointer position, or null when there is none. Read by the next frame; no layout is read. */
  setPointer(p: Point | null): void;
  /** True while a frame is scheduled. */
  running(): boolean;
}

/**
 * The one animation loop of the Home (home-alive design, "Loop"). One frame request at a time. It stops when the gate
 * says motion is not allowed (reduced motion, Motion off or a hidden tab) and restarts when it is. It reads no layout.
 * A rolling window of frames measures the frame rate and calls `onSlow` once per slow window.
 */
export function createHomeLoop(deps: HomeLoopDeps): HomeLoop {
  let wanted = false;
  let id: number | null = null;
  let last: number | null = null;
  // The start of the current frame-rate window, on the frames' own clock (a frame's timestamp may be on a different clock from `now`).
  let windowStart: number | null = null;
  let frames = 0;
  let pointer: Point | null = null;

  const schedule = (): void => {
    id = deps.raf(frame);
  };
  const frame = (stamp?: number): void => {
    id = null;
    if (!wanted || !deps.gate.allowed()) return;
    // The frame's own time when the host gives one (a real browser does), otherwise the clock.
    const t = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : deps.now();
    const dt = last === null ? 0 : t - last;
    last = t;
    if (windowStart === null) windowStart = t;
    frames += 1;
    if (t - windowStart >= HOME_FPS_WINDOW_MS) {
      const fps = (frames * 1000) / (t - windowStart);
      windowStart = t;
      frames = 0;
      if (fps < HOME_FPS_FLOOR) deps.onSlow();
    }
    deps.onFrame(dt, pointer);
    if (wanted && deps.gate.allowed() && id === null) schedule();
  };
  const begin = (): void => {
    if (id !== null || !wanted || !deps.gate.allowed()) return;
    // A fresh clock after a pause, so the gap while hidden is not read as slow frames.
    last = null;
    windowStart = null;
    frames = 0;
    schedule();
  };
  const halt = (): void => {
    if (id !== null) deps.caf(id);
    id = null;
  };
  const off = deps.gate.subscribe((allowed) => (allowed ? begin() : halt()));

  return {
    start() {
      wanted = true;
      begin();
    },
    stop() {
      wanted = false;
      halt();
      off();
    },
    setPointer(p) {
      pointer = p;
    },
    running: () => id !== null,
  };
}

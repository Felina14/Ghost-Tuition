import type { Clock } from '../clock';
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import type { NormalisedFrame } from '../types/frame';
import type { Recording, RecordingFrame } from '../types/lesson';

export type PlayerState = 'Stopped' | 'Playing' | 'PausedPlayback' | 'Ended';

export interface PlayerOptions {
  readonly clock: Clock;
  /** Reduced_Motion: nothing starts by itself, and the step controls are the main way to move (Req 10.5). */
  readonly reducedMotion: boolean;
  /** Called with the frame to show and its index whenever the shown frame changes. */
  readonly onFrame: (frame: NormalisedFrame, index: number) => void;
  /** Called once each time playback reaches the end (Req 10.3). */
  readonly onComplete?: () => void;
}

/**
 * What the demonstration controls need from something that plays a demonstration: the recording Player, or the player of a generated demonstration (first-run-fixes).
 * A "frame" is a recorded frame or a step of a generated demonstration.
 */
export interface DemoControls {
  /** What `frameIndex` and `frameCount` count: recorded frames (the default) or the steps of a generated demonstration. */
  readonly unit?: 'frame' | 'step';
  state(): PlayerState;
  /** Index of the frame being shown. */
  frameIndex(): number;
  frameCount(): number;
  speed(): number;
  /** The host may start the demonstration by itself only when this is true (Req 10.5). */
  readonly autoplayAllowed: boolean;
  /** Starts playback only if autoplay is allowed. Returns whether it was queued. */
  autoplay(): boolean;
  /** Queued commands, applied by the next `tick()`. When `restart` is queued with `play`, `pause` or `resume` in the same tick, restart wins (Req 10.7). */
  play(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  /** Applied at once: shows frame `index` as a static pose and pauses (Req 10.6). */
  seek(index: number): void;
  /** seek(frameIndex() + delta). */
  step(delta: number): void;
  /** Applied at once, clamped to PLAYBACK_SPEED_MIN..PLAYBACK_SPEED_MAX (Req 10.2). */
  setSpeed(speed: number): void;
  /** Advances playback to the clock's time and applies queued commands. The host calls it on every animation frame. */
  tick(): void;
  /** Listener for any change of state, frame or speed (the controls use it). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** The recording Player: everything the controls need, and nothing else. */
export interface Player extends DemoControls {}

/** A recorded frame as the normalised frame the Avatar draws. */
export function toNormalisedFrame(recording: Recording, frame: RecordingFrame): NormalisedFrame {
  if (recording.mode === 'body') {
    return { mode: 'body', t: frame.t, confidence: 1, pose: frame.pose ?? [], ...(frame.hands ? { hands: frame.hands } : {}), ...(frame.face ? { face: frame.face } : {}) };
  }
  return { mode: 'hand', t: frame.t, confidence: 1, hands: frame.hands ?? {} };
}

type Command = { readonly type: 'play' | 'pause' | 'resume' | 'restart'; readonly at: number };

/** Index of the last frame with t <= position (frames are in timestamp order); 0 before the first frame. */
export function frameAt(frames: readonly RecordingFrame[], positionMs: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((frames[mid] as RecordingFrame).t <= positionMs) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * Playback controller (Req 10, design.md "Player"). Position is advanced from the injected clock,
 * so it is testable without a browser. Frames are shown in timestamp order; when a tick is late,
 * the frame that belongs to the current time is shown and the ones in between are skipped.
 */
export function createPlayer(recording: Recording, opts: PlayerOptions): Player {
  const frames = recording.frames;
  const lastIndex = frames.length - 1;
  const endMs = frames.length === 0 ? 0 : (frames[lastIndex] as RecordingFrame).t;
  let state: PlayerState = 'Stopped';
  let index = 0;
  let positionMs = frames.length === 0 ? 0 : (frames[0] as RecordingFrame).t;
  let speed = 1;
  let lastAt = opts.clock.now();
  let completedThisRun = false;
  let queue: Command[] = [];
  const listeners = new Set<() => void>();

  const notify = (): void => listeners.forEach((l) => l());
  const show = (i: number): void => {
    index = i;
    const f = frames[i];
    if (f) opts.onFrame(toNormalisedFrame(recording, f), i);
  };

  /** Moves the position forward to time `at` while Playing, showing the frame that belongs there. */
  const advance = (at: number): void => {
    if (state === 'Playing') {
      positionMs += Math.max(0, at - lastAt) * speed;
      const target = frames.length === 0 ? 0 : Math.min(frameAt(frames, positionMs), lastIndex);
      if (target !== index) show(target);
      if (positionMs >= endMs) finish();
    }
    lastAt = Math.max(lastAt, at);
  };

  const finish = (): void => {
    state = 'Ended';
    positionMs = endMs;
    if (!completedThisRun) {
      completedThisRun = true;
      opts.onComplete?.();
    }
  };

  const startFromBeginning = (at: number): void => {
    positionMs = frames.length === 0 ? 0 : (frames[0] as RecordingFrame).t;
    completedThisRun = false;
    lastAt = at;
    state = 'Playing';
    if (frames.length > 0 && index !== 0) show(0); // frame 0 is already on screen when index is 0
    if (frames.length === 0) finish();
  };

  const apply = (cmd: Command): void => {
    switch (cmd.type) {
      case 'restart':
        startFromBeginning(cmd.at);
        break;
      case 'play':
        if (state === 'Stopped' || state === 'Ended') startFromBeginning(cmd.at);
        else if (state === 'PausedPlayback') {
          state = 'Playing';
          lastAt = cmd.at;
        }
        break;
      case 'resume':
        if (state === 'PausedPlayback') {
          state = 'Playing';
          lastAt = cmd.at;
        }
        break;
      case 'pause':
        if (state === 'Playing') state = 'PausedPlayback';
        break;
    }
  };

  if (frames.length > 0) show(0); // the first frame is shown at rest

  const player: Player = {
    state: () => state,
    frameIndex: () => index,
    frameCount: () => frames.length,
    speed: () => speed,
    autoplayAllowed: !opts.reducedMotion,
    autoplay() {
      if (opts.reducedMotion) return false;
      player.play();
      return true;
    },
    play: () => void queue.push({ type: 'play', at: opts.clock.now() }),
    pause: () => void queue.push({ type: 'pause', at: opts.clock.now() }),
    resume: () => void queue.push({ type: 'resume', at: opts.clock.now() }),
    restart: () => void queue.push({ type: 'restart', at: opts.clock.now() }),
    seek(i) {
      if (frames.length === 0 || !Number.isFinite(i)) return;
      advance(opts.clock.now());
      const target = Math.max(0, Math.min(Math.trunc(i), lastIndex));
      positionMs = (frames[target] as RecordingFrame).t;
      state = 'PausedPlayback';
      if (target !== index) show(target);
      notify();
    },
    step(delta) {
      player.seek(index + Math.trunc(delta));
    },
    setSpeed(s) {
      if (!Number.isFinite(s)) return;
      advance(opts.clock.now()); // time so far counts at the old speed
      speed = Math.max(PLAYBACK_SPEED_MIN, Math.min(s, PLAYBACK_SPEED_MAX));
      notify();
    },
    tick() {
      const now = opts.clock.now();
      const pending = queue;
      queue = [];
      const before = `${state}|${index}|${speed}`;
      if (pending.some((c) => c.type === 'restart')) {
        // Restart wins over pause, resume and play requested in the same tick (Req 10.7).
        startFromBeginning(now);
      } else {
        for (const cmd of pending) {
          advance(cmd.at);
          apply(cmd);
        }
      }
      advance(now);
      if (`${state}|${index}|${speed}` !== before) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return player;
}

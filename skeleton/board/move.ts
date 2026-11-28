// Showing a described move on the board (task 15.6): the counters slide between two states while a caption is shown.
// The interpolation is pure. The player takes its scheduler and its sink as arguments, so tests need no real timer or DOM.
import { BOARD_MOVE_MS } from '../constants';
import { counterPositions } from './layout';
import type { BoardState, CounterPos } from './types';

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);
/** A smooth, monotone ease: it starts and ends gently and never goes back. */
const ease = (t: number): number => t * t * (3 - 2 * t);

/** Where every counter is, `progress` of the way (0 to 1) from the state `from` to the state `to`. Boards of a different size jump to `to`. */
export function interpolate(from: BoardState, to: BoardState, progress: number): CounterPos[] {
  const end = counterPositions(to.columns);
  if (from.columns.length !== to.columns.length) return end;
  const start = counterPositions(from.columns);
  const k = ease(clamp01(Number.isFinite(progress) ? progress : 1));
  return end.map((e, i) => {
    const s = start[i] as CounterPos;
    return { ...e, x: s.x + (e.x - s.x) * k, y: s.y + (e.y - s.y) * k };
  });
}

/** What the player draws into. */
export interface MoveSink {
  /** Draws counters at these positions, or at their own state's positions when null. */
  drawFrames(frames: readonly CounterPos[] | null): void;
  setCaption(text: string): void;
}

export interface MoveScheduler {
  now(): number;
  request(callback: () => void): number;
  cancel(handle: number): void;
}

export interface MovePlayer {
  /** Shows the caption and slides the counters. `onDone` is called once at the end, not after a cancel. */
  play(from: BoardState, to: BoardState, caption: string, onDone?: () => void): void;
  /** Stops a move in progress and puts the counters back at their own positions. */
  cancel(): void;
}

export function createMovePlayer(deps: { readonly sink: MoveSink; readonly scheduler: MoveScheduler; readonly reducedMotion: () => boolean }): MovePlayer {
  let handle: number | null = null;
  const stop = (): void => {
    if (handle !== null) deps.scheduler.cancel(handle);
    handle = null;
  };
  return {
    play(from, to, caption, onDone) {
      stop();
      deps.sink.setCaption(caption);
      // Under Reduced_Motion the counters jump to where the move ends and the caption says what happened.
      if (deps.reducedMotion()) {
        deps.sink.drawFrames(interpolate(from, to, 1));
        onDone?.();
        return;
      }
      const began = deps.scheduler.now();
      const step = (): void => {
        const progress = (deps.scheduler.now() - began) / BOARD_MOVE_MS;
        if (progress >= 1) {
          handle = null;
          deps.sink.drawFrames(interpolate(from, to, 1));
          onDone?.();
          return;
        }
        deps.sink.drawFrames(interpolate(from, to, progress));
        handle = deps.scheduler.request(step);
      };
      step();
    },
    cancel() {
      stop();
      deps.sink.drawFrames(null);
    },
  };
}

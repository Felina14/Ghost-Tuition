import { RECORDING_FRAME_RATE_HZ } from '../constants';
import type { Clock } from '../clock';
import type { HandsOf, NormalisationMode, NormalisedFrame, Point3 } from '../types/frame';
import type { Recording, RecordingFrame } from '../types/lesson';

export type StopResult =
  | { readonly ok: true; readonly recording: Recording; readonly frameCount: number; readonly durationMs: number }
  | { readonly ok: false; readonly error: 'Recording is empty' };

export interface Recorder {
  /** Begins a recording; the clock reading now is time zero. */
  start(): void;
  /** Gives the recorder the latest frame the gate delivered. Returns false when it was not accepted. */
  push(frame: NormalisedFrame): boolean;
  /** Takes one sample of the latest frame. The host calls this every 1000 / RECORDING_FRAME_RATE_HZ ms. */
  sample(): void;
  /** True while the gate is Paused: frames are discarded and the Recording is marked with a gap. */
  setPaused(paused: boolean): void;
  stop(): StopResult;
}

const clean = (n: number): number => (n === 0 ? 0 : n); // maps -0 to 0, which JSON cannot carry
const point = (p: Point3): Point3 => ({ x: clean(p.x), y: clean(p.y), z: clean(p.z) });
const points = (ps: readonly Point3[]): Point3[] => ps.map(point);
const hands = (h: HandsOf<Point3>): HandsOf<Point3> => ({
  ...(h.left ? { left: points(h.left) } : {}),
  ...(h.right ? { right: points(h.right) } : {}),
});

function toRecordingFrame(f: NormalisedFrame, t: number): RecordingFrame {
  const flags = f.handFlags && (f.handFlags.left || f.handFlags.right) ? { handFlags: { ...(f.handFlags.left ? { left: f.handFlags.left } : {}), ...(f.handFlags.right ? { right: f.handFlags.right } : {}) } } : {};
  if (f.mode === 'body') {
    return { t, pose: points(f.pose), ...(f.hands ? { hands: hands(f.hands) } : {}), ...(f.face ? { face: points(f.face) } : {}), ...flags };
  }
  return { t, hands: hands(f.hands), ...flags };
}

/**
 * Recorder core (Req 8). Samples the latest delivered frame at a fixed rate (nearest-previous) and
 * stores `t` relative to the start. Frames received while paused are discarded and the Recording is
 * marked with a gap. A frame from before a pause is never sampled after it.
 */
export function createRecorder(clock: Clock, mode: NormalisationMode): Recorder {
  let startedAt = 0;
  let frames: RecordingFrame[] = [];
  let latest: NormalisedFrame | null = null;
  let paused = false;
  let hasGap = false;

  return {
    start() {
      startedAt = clock.now();
      frames = [];
      latest = null;
      paused = false;
      hasGap = false;
    },
    push(frame) {
      if (paused) {
        hasGap = true;
        return false;
      }
      if (frame.mode !== mode) return false;
      latest = frame;
      return true;
    },
    sample() {
      if (paused) {
        hasGap = true;
        return;
      }
      if (!latest) return;
      frames.push(toRecordingFrame(latest, Math.max(0, clock.now() - startedAt)));
    },
    setPaused(next) {
      if (next) {
        hasGap = true;
        latest = null;
      }
      paused = next;
    },
    stop() {
      if (frames.length === 0) return { ok: false, error: 'Recording is empty' };
      const recording: Recording = { formatVersion: 1, frameRate: RECORDING_FRAME_RATE_HZ, mode, hasGap, frames };
      const last = frames[frames.length - 1] as RecordingFrame;
      return { ok: true, recording, frameCount: frames.length, durationMs: last.t };
    },
  };
}

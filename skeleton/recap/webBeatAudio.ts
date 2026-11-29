// The real sound of the beat, with Web Audio (G3). Browser-bound and kept small: a context made inside the learner's action, a master gain for
// the mute, and one short sine tone per beat sound with its own quick attack and release. Checked against the MDN Web Audio guides: a context
// must be created or resumed from a user gesture; `GainNode.gain` takes `setValueAtTime` and `linearRampToValueAtTime`; an `OscillatorNode` takes
// `start(when)` and `stop(when)`.
import type { BeatAudio } from './beatPlayer';

interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  cancelScheduledValues?(time: number): unknown;
}
interface NodeLike {
  connect(destination: unknown): unknown;
  disconnect?(): void;
}
interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
interface OscillatorLike extends NodeLike {
  type: string;
  readonly frequency: { value: number };
  start(when?: number): void;
  stop(when?: number): void;
}

/** The part of an AudioContext the beat uses. A real `AudioContext` fits. */
export interface WebAudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): GainLike;
  createOscillator(): OscillatorLike;
}

/** Seconds of attack and release on each tone, so a tone never clicks. */
const EDGE_SEC = 0.01;
/** Seconds the mute takes, so switching the beat off never clicks either. */
const MUTE_RAMP_SEC = 0.02;

/** The beat's sound on a Web Audio context from `create`. `create` is called inside `start()`, which the caller runs from the learner's action. */
export function createWebBeatAudio(create: () => WebAudioContextLike): BeatAudio {
  let ctx: WebAudioContextLike | null = null;
  let master: GainLike | null = null;
  return {
    async start() {
      try {
        ctx = create();
        if (ctx.state === 'suspended') await ctx.resume();
        if (ctx.state !== 'running') return false;
        master = ctx.createGain();
        master.gain.value = 1;
        master.connect(ctx.destination);
        return true;
      } catch {
        return false;
      }
    },
    now: () => ctx?.currentTime ?? 0,
    tone(atSec, freqHz, durMs, gain) {
      if (!ctx || !master) return;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freqHz;
      const end = atSec + durMs / 1000;
      env.gain.setValueAtTime(0, atSec);
      env.gain.linearRampToValueAtTime(gain, atSec + Math.min(EDGE_SEC, durMs / 2000));
      env.gain.linearRampToValueAtTime(0, end);
      osc.connect(env);
      env.connect(master);
      osc.start(atSec);
      osc.stop(end + EDGE_SEC);
    },
    setMuted(muted) {
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues?.(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(muted ? 0 : 1, t + MUTE_RAMP_SEC);
    },
    stop() {
      const c = ctx;
      ctx = null;
      master = null;
      if (c) void c.close().catch(() => undefined);
    },
  };
}

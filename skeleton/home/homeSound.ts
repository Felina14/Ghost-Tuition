import { HOME_AMBIENCE_FILTER_HZ, HOME_SOUND_MASTER_GAIN } from '../constants';

/** The sounds of the Home (home-alive Req 7). All are made here from oscillators and filtered noise: no audio file is loaded. */
export type HomeCue = 'creak' | 'pop' | 'rattle' | 'bell';
export const HOME_CUES: readonly HomeCue[] = ['creak', 'pop', 'rattle', 'bell'];

/** What the eye gets for each sound, so no information is only audible (Req 7.8; accessibility.md). */
export const CUE_VISIBLE_EFFECT: Readonly<Record<HomeCue, string>> = {
  creak: 'the door swings open and warm light spills out',
  pop: 'the ghost bursts into a puff and the word "boo" shows',
  rattle: 'Bones does a trick and says a line in his bubble',
  bell: 'the bell swings, or shows the word "Ding" when motion is off',
};

// The slice of Web Audio the sounds use, so a test can stand in for it and nothing else can be reached.
interface ParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  exponentialRampToValueAtTime(v: number, t: number): unknown;
}
interface NodeLike {
  connect(to: unknown): unknown;
  disconnect?(): void;
}
interface OscLike extends NodeLike {
  type: string;
  readonly frequency: ParamLike;
  start(t?: number): void;
  stop(t?: number): void;
}
interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
interface FilterLike extends NodeLike {
  type: string;
  readonly frequency: ParamLike;
  readonly Q: ParamLike;
}
interface BufferLike {
  getChannelData(channel: number): Float32Array;
}
interface SourceLike extends NodeLike {
  buffer: unknown;
  loop: boolean;
  start(t?: number): void;
  stop(t?: number): void;
}
export interface HomeAudioContext {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly sampleRate: number;
  createOscillator(): OscLike;
  createGain(): GainLike;
  createBiquadFilter(): FilterLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): SourceLike;
  resume?(): Promise<void>;
  suspend?(): Promise<void>;
  close?(): Promise<void>;
}

export interface HomeSoundDeps {
  /** Makes the audio context, or null when there is none. Called at most once, and only after the first click or key with the toggle on. */
  readonly createContext?: () => HomeAudioContext | null;
}

export interface HomeSound {
  /** The first click or key of the visit happened. Sound may start from now, if the toggle is on (Req 7.2). */
  openGate(): void;
  /** The sound toggle. Off by default (Req 7.3). */
  setOn(on: boolean): void;
  isOn(): boolean;
  play(cue: HomeCue): void;
  /** The tab is hidden. */
  suspend(): void;
  resume(): void;
  destroy(): void;
}

/** Seconds of noise in the looped buffer. Long enough that the loop is not heard as a repeat. */
const NOISE_SECONDS = 2;
/** Pre-master level of the ambience, as a share of the master gain: a soft bed under the cues. */
const AMBIENCE_LEVEL = 0.35;

function defaultContext(): HomeAudioContext | null {
  const g = globalThis as { AudioContext?: new () => HomeAudioContext; webkitAudioContext?: new () => HomeAudioContext };
  const C = g.AudioContext ?? g.webkitAudioContext;
  return C ? new C() : null;
}

/**
 * The Home's sounds. Nothing is made, not even the audio context, until the first click or key and the toggle is on. Every sound goes through one
 * master gain of `HOME_SOUND_MASTER_GAIN` (at most 0.25). If the context cannot be made, or any call fails, the sound turns itself into a silent no-op
 * and the Home stays fully usable (Req 7.6). It decides nothing and is never read by any judging code.
 */
export function createHomeSound(deps: HomeSoundDeps = {}): HomeSound {
  const make = deps.createContext ?? defaultContext;
  let gate = false;
  let on = false;
  let broken = false;
  let ctx: HomeAudioContext | null = null;
  let master: GainLike | null = null;
  let ambience: { stop(): void } | null = null;

  const fail = (): void => {
    broken = true;
    try {
      ambience?.stop();
    } catch {
      // Already failing: nothing more to do.
    }
    ambience = null;
  };

  /** The context, made now if the gate is open and the toggle is on. Null when no sound may be made. */
  function context(): HomeAudioContext | null {
    if (broken || !gate || !on) return null;
    if (ctx) return ctx;
    try {
      const c = make();
      if (!c) {
        broken = true;
        return null;
      }
      const m = c.createGain();
      m.gain.value = HOME_SOUND_MASTER_GAIN;
      m.connect(c.destination);
      ctx = c;
      master = m;
      return c;
    } catch {
      fail();
      return null;
    }
  }

  const envelope = (c: HomeAudioContext, g: GainLike, t: number, peak: number, attack: number, length: number): void => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    void c;
  };

  const noiseBuffer = (c: HomeAudioContext, seconds: number): BufferLike => {
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * seconds)), c.sampleRate);
    const data = buf.getChannelData(0);
    // A small fixed-seed generator: the same noise every time, no `Math.random`.
    let s = 12345;
    for (let i = 0; i < data.length; i += 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    return buf;
  };

  const startAmbience = (c: HomeAudioContext): void => {
    if (ambience || !master) return;
    // Soft night wind: low-passed noise, with a very slow oscillator swelling it.
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, NOISE_SECONDS);
    src.loop = true;
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = HOME_AMBIENCE_FILTER_HZ;
    const level = c.createGain();
    level.gain.value = AMBIENCE_LEVEL;
    const swell = c.createOscillator();
    swell.type = 'sine';
    swell.frequency.value = 0.08;
    const depth = c.createGain();
    depth.gain.value = AMBIENCE_LEVEL * 0.5;
    swell.connect(depth);
    depth.connect(level.gain);
    src.connect(low);
    low.connect(level);
    level.connect(master);
    src.start();
    swell.start();
    ambience = {
      stop() {
        src.stop();
        swell.stop();
      },
    };
  };

  const note = (c: HomeAudioContext, type: string, from: number, to: number, t: number, length: number, peak: number, via?: FilterLike): void => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = c.createGain();
    envelope(c, g, t, peak, Math.min(0.02, length / 4), length);
    o.connect(via ?? g);
    if (via) via.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + length + 0.05);
  };

  const burst = (c: HomeAudioContext, t: number, length: number, peak: number): void => {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, length + 0.05);
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2200;
    band.Q.value = 1.5;
    const g = c.createGain();
    envelope(c, g, t, peak, 0.004, length);
    src.connect(band);
    band.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + length + 0.05);
  };

  const cues: Readonly<Record<HomeCue, (c: HomeAudioContext, t: number) => void>> = {
    // A wooden creak: a sawtooth sliding down through a narrow band, with a second slightly detuned voice.
    creak(c, t) {
      for (const detune of [1, 1.035]) {
        const band = c.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 520;
        band.Q.value = 5;
        note(c, 'sawtooth', 150 * detune, 82 * detune, t, 0.5, 0.5, band);
      }
    },
    // A soft pop: a sine falling fast.
    pop(c, t) {
      note(c, 'sine', 640, 130, t, 0.14, 0.8);
    },
    // A rattle of bones: four short clicks of filtered noise.
    rattle(c, t) {
      [0, 0.07, 0.15, 0.22].forEach((dt, i) => burst(c, t + dt, 0.045, 0.7 - i * 0.1));
    },
    // A bell: two sines, the second a fifth above, ringing out.
    bell(c, t) {
      note(c, 'sine', 880, 880, t, 1.4, 0.6);
      note(c, 'sine', 1320, 1320, t, 1.0, 0.3);
    },
  };

  return {
    openGate() {
      gate = true;
      if (!on) return;
      const c = context();
      if (c) this.resume();
      try {
        if (c) startAmbience(c);
      } catch {
        fail();
      }
    },
    setOn(v) {
      on = v;
      if (!v) {
        try {
          ambience?.stop();
        } catch {
          fail();
        }
        ambience = null;
        return;
      }
      const c = context();
      try {
        if (c) startAmbience(c);
      } catch {
        fail();
      }
    },
    isOn: () => on,
    play(cue) {
      const c = context();
      if (!c) return;
      try {
        cues[cue](c, c.currentTime);
      } catch {
        fail();
      }
    },
    suspend() {
      try {
        void ctx?.suspend?.()?.catch(fail);
      } catch {
        fail();
      }
    },
    resume() {
      try {
        void ctx?.resume?.()?.catch(fail);
      } catch {
        fail();
      }
    },
    destroy() {
      try {
        ambience?.stop();
        void ctx?.close?.()?.catch(() => undefined);
      } catch {
        // Gone anyway.
      }
      ambience = null;
      ctx = null;
      master = null;
      broken = true;
    },
  };
}

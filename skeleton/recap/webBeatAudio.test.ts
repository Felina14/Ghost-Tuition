import { describe, expect, it } from 'vitest';
import { createWebBeatAudio, type WebAudioContextLike } from './webBeatAudio';

// The Web Audio side of the beat with a fake context (app-ghostwriter tasks 8.3, 8.6): no real audio.

function fakeContext(over: { state?: string; resume?: () => Promise<void>; close?: () => Promise<void> } = {}) {
  const log: string[] = [];
  const oscillators: { type: string; freq: number; started: number | null; stopped: number | null; connected: unknown }[] = [];
  const gains: { schedule: string[]; value: number; connected: unknown }[] = [];
  let state = over.state ?? 'running';
  const ctx: WebAudioContextLike = {
    get state() { return state; },
    currentTime: 3,
    destination: 'DEST',
    resume: over.resume ?? (async () => void ((state = 'running'), log.push('resume'))),
    close: over.close ?? (async () => void log.push('close')),
    createGain() {
      const g = { schedule: [] as string[], value: 1, connected: null as unknown };
      gains.push(g);
      return {
        gain: {
          get value() { return g.value; },
          set value(v: number) { g.value = v; },
          setValueAtTime: (v: number, t: number) => void g.schedule.push(`set(${v},${t})`),
          linearRampToValueAtTime: (v: number, t: number) => void g.schedule.push(`ramp(${v},${t})`),
          cancelScheduledValues: (t: number) => void g.schedule.push(`cancel(${t})`),
        },
        connect: (d: unknown) => void (g.connected = d),
      };
    },
    createOscillator() {
      const o = { type: '', freq: 0, started: null as number | null, stopped: null as number | null, connected: null as unknown };
      oscillators.push(o);
      return {
        get type() { return o.type; },
        set type(v: string) { o.type = v; },
        frequency: { get value() { return o.freq; }, set value(v: number) { o.freq = v; } },
        connect: (d: unknown) => void (o.connected = d),
        start: (t?: number) => void (o.started = t ?? 0),
        stop: (t?: number) => void (o.stopped = t ?? 0),
      };
    },
  };
  return { ctx, log, oscillators, gains, setState: (s: string) => void (state = s) };
}

describe('createWebBeatAudio', () => {
  it('creates the context only when start() is called, and resumes a suspended one', async () => {
    let made = 0;
    const f = fakeContext({ state: 'suspended' });
    const audio = createWebBeatAudio(() => (made++, f.ctx));
    expect(made).toBe(0);
    const p = audio.start();
    expect(made).toBe(1); // inside the same call, so inside the learner's action
    expect(await p).toBe(true);
    expect(f.log).toContain('resume');
  });

  it('says no when the context stays suspended, when it cannot be made, and when resume fails', async () => {
    const stuck = fakeContext({ state: 'suspended', resume: async () => undefined });
    expect(await createWebBeatAudio(() => stuck.ctx).start()).toBe(false);
    expect(await createWebBeatAudio(() => { throw new Error('no audio'); }).start()).toBe(false);
    const failing = fakeContext({ state: 'suspended', resume: async () => { throw new Error('blocked'); } });
    expect(await createWebBeatAudio(() => failing.ctx).start()).toBe(false);
  });

  it('plays a tone as a short sine with a quick attack and release, scheduled at its time, through the master gain', async () => {
    const f = fakeContext();
    const audio = createWebBeatAudio(() => f.ctx);
    await audio.start();
    expect(audio.now()).toBe(3);
    audio.tone(5, 110, 140, 0.2);
    const [master, env] = f.gains;
    expect(master?.connected).toBe('DEST');
    expect(env?.schedule).toEqual(['set(0,5)', 'ramp(0.2,5.01)', 'ramp(0,5.14)']);
    expect(env?.connected).not.toBeNull(); // the envelope is connected to the master gain
    expect(f.oscillators[0]?.connected).not.toBeNull(); // and the oscillator to the envelope
    const osc = f.oscillators[0];
    expect(osc).toMatchObject({ type: 'sine', freq: 110, started: 5 });
    expect(osc?.stopped).toBeCloseTo(5.15, 6);
  });

  it('a very short tone gets a shorter attack so the envelope stays in order', async () => {
    const f = fakeContext();
    const audio = createWebBeatAudio(() => f.ctx);
    await audio.start();
    audio.tone(1, 880, 5, 0.1);
    expect(f.gains[1]?.schedule).toEqual(['set(0,1)', 'ramp(0.1,1.0025)', 'ramp(0,1.005)']);
  });

  it('mutes and unmutes with a short ramp on the master gain', async () => {
    const f = fakeContext();
    const audio = createWebBeatAudio(() => f.ctx);
    await audio.start();
    audio.setMuted(true);
    audio.setMuted(false);
    const sched = f.gains[0]?.schedule ?? [];
    expect(sched).toContain('ramp(0,3.02)');
    expect(sched).toContain('ramp(1,3.02)');
  });

  it('does nothing before start() and after stop(), and stop() closes the context once', async () => {
    const f = fakeContext();
    const audio = createWebBeatAudio(() => f.ctx);
    audio.tone(1, 100, 100, 0.1);
    audio.setMuted(true);
    expect(f.oscillators).toHaveLength(0);
    expect(audio.now()).toBe(0);
    await audio.start();
    audio.stop();
    audio.stop();
    audio.tone(1, 100, 100, 0.1);
    expect(f.oscillators).toHaveLength(0);
    expect(f.log.filter((l) => l === 'close')).toHaveLength(1);
  });

  it('a close that fails is not an error', async () => {
    const f = fakeContext({ close: async () => { throw new Error('x'); } });
    const audio = createWebBeatAudio(() => f.ctx);
    await audio.start();
    expect(() => audio.stop()).not.toThrow();
  });
});

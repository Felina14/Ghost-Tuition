import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BEAT_FADE_IN_MS, BEAT_LOOKAHEAD_MS, BEAT_MARKERS, BEAT_MAX_GAIN, BEAT_MAX_MS, BEAT_TICK_INTERVAL_MS } from '../constants';
import { beatMs } from './beat';
import { createBeatPlayer, type BeatAudio } from './beatPlayer';

// The beat player with a fake audio, fake timers and a fake clock (app-ghostwriter tasks 8.3, 8.6). No sound, no real time.

interface Tone { at: number; hz: number; durMs: number; gain: number }

function setup(opts: { audio?: 'ok' | 'fail' | 'reject' | 'throw' | 'none'; audioOffset?: number } = {}) {
  const calls: string[] = [];
  const tones: Tone[] = [];
  let clock = 0;
  let timer: (() => void) | null = null;
  let cleared = 0;
  let resolve: (v: boolean) => void = () => undefined;
  let rejectIt: (e: unknown) => void = () => undefined;
  const mode = opts.audio ?? 'ok';
  const audio: BeatAudio | null =
    mode === 'none'
      ? null
      : {
          start: () => {
            calls.push('start');
            if (mode === 'throw') throw new Error('no audio');
            return new Promise<boolean>((res, rej) => {
              resolve = res;
              rejectIt = rej;
            });
          },
          now: () => clock / 1000 + (opts.audioOffset ?? 100),
          tone: (at, hz, durMs, gain) => void tones.push({ at, hz, durMs, gain }),
          setMuted: (m) => void calls.push(`mute:${m}`),
          stop: () => void calls.push('stop'),
        };
  const player = createBeatPlayer({
    audio,
    timers: { setInterval: (fn) => ((timer = fn), 1), clearInterval: () => void (cleared++, (timer = null)) },
    now: () => clock,
  });
  /** Moves the clock and runs the timer once, as a browser would. */
  const advance = (ms: number): void => {
    clock += ms;
    timer?.();
  };
  const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
  };
  return { player, calls, tones, advance, flush, ok: (v = true) => resolve(v), reject: (e: unknown) => rejectIt(e), cleared: () => cleared, timerActive: () => timer !== null };
}

describe('the beat player starts only on the learner\'s action', () => {
  it('makes no sound and starts no audio before start() is called', async () => {
    const s = setup();
    await s.flush();
    expect(s.calls).toEqual([]);
    expect(s.tones).toEqual([]);
    expect(s.player.state()).toMatchObject({ phase: 'idle', sound: 'starting' });
    expect(s.timerActive()).toBe(false);
  });

  it('start() asks the audio to start at once (inside the same call), and plays nothing until the audio says it can', async () => {
    const s = setup();
    s.player.start(90, null);
    expect(s.calls).toEqual(['start']);
    s.advance(500);
    expect(s.tones).toEqual([]);
    expect(s.player.state()).toMatchObject({ phase: 'running', sound: 'starting' });
    s.ok();
    await s.flush();
    expect(s.player.state().sound).toBe('on');
    s.advance(BEAT_TICK_INTERVAL_MS);
    expect(s.tones.length).toBeGreaterThan(0);
  });
});

describe('sound and fade', () => {
  it('schedules the sounds ahead on the audio clock, starts below the cap, never exceeds it, and never schedules a sound twice', async () => {
    const s = setup();
    s.player.start(90, null);
    s.ok();
    await s.flush();
    for (let i = 0; i < 400; i++) s.advance(BEAT_TICK_INTERVAL_MS); // 40 seconds
    expect(s.tones.length).toBeGreaterThan(40);
    expect(s.tones[0]?.gain ?? 1).toBeLessThan(BEAT_MAX_GAIN);
    for (const t of s.tones) {
      expect(t.gain).toBeGreaterThanOrEqual(0);
      expect(t.gain).toBeLessThanOrEqual(BEAT_MAX_GAIN);
    }
    const times = s.tones.map((t) => t.at);
    expect(new Set(times).size).toBe(times.length);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    // The gain at the fade's end is the cap; the fade is gradual.
    const early = s.tones.filter((t) => t.at < 100 + BEAT_FADE_IN_MS / 2000);
    expect(Math.max(...early.map((t) => t.gain))).toBeLessThan(BEAT_MAX_GAIN);
  });

  it('keeps the beat\'s time zero aligned with the visual clock even when the audio starts late', async () => {
    const s = setup({ audioOffset: 50 });
    s.player.start(60, null);
    s.advance(300); // 300 ms pass before the audio is ready
    s.ok();
    await s.flush();
    s.advance(BEAT_TICK_INTERVAL_MS);
    // The pulse at beat time 1000 ms is at audio second 50 + (1000 / 1000) - 0 = 51, whatever the delay.
    const first = s.tones.find((t) => t.hz < 200 && t.at >= 50.9);
    expect(first?.at).toBeCloseTo(50 + 1, 3);
  });

  it('mutes at once and never schedules a sound while muted; unmuting brings it back', async () => {
    const s = setup();
    s.player.start(120, null);
    s.ok();
    await s.flush();
    s.advance(BEAT_TICK_INTERVAL_MS);
    s.player.setMuted(true);
    expect(s.calls).toContain('mute:true');
    expect(s.player.state().sound).toBe('muted');
    const before = s.tones.length;
    for (let i = 0; i < 30; i++) s.advance(BEAT_TICK_INTERVAL_MS);
    expect(s.tones.length).toBe(before);
    s.player.setMuted(false);
    expect(s.calls).toContain('mute:false');
    expect(s.player.state().sound).toBe('on');
    for (let i = 0; i < 30; i++) s.advance(BEAT_TICK_INTERVAL_MS);
    expect(s.tones.length).toBeGreaterThan(before);
  });
});

describe('when sound cannot start the visual beat goes on (Req 11.7)', () => {
  for (const mode of ['fail', 'reject', 'throw', 'none'] as const) {
    it(`with audio that ${mode === 'none' ? 'does not exist' : mode === 'fail' ? 'says no' : mode === 'reject' ? 'rejects' : 'throws'}: no sound, no error, the marker still moves`, async () => {
      const s = setup({ audio: mode });
      s.player.start(120, null);
      if (mode === 'fail') s.ok(false);
      if (mode === 'reject') s.reject(new Error('blocked'));
      await s.flush();
      expect(s.player.state().sound).toBe('unavailable');
      const seen = new Set<number>();
      for (let i = 0; i < 60; i++) {
        s.advance(BEAT_TICK_INTERVAL_MS);
        seen.add(s.player.state().marker);
      }
      expect(s.tones).toEqual([]);
      expect(seen.size).toBe(BEAT_MARKERS);
      expect(s.player.state().phase).toBe('running');
    });
  }
});

describe('stopping (Req 11.4)', () => {
  it('stop() ends the beat at once: the timer is cleared, the audio is silenced, and no more sound is scheduled', async () => {
    const s = setup();
    s.player.start(90, null);
    s.ok();
    await s.flush();
    s.advance(BEAT_TICK_INTERVAL_MS);
    const n = s.tones.length;
    s.player.stop();
    expect(s.player.state().phase).toBe('stopped');
    expect(s.calls).toContain('stop');
    expect(s.cleared()).toBe(1);
    expect(s.timerActive()).toBe(false);
    s.advance(5000);
    expect(s.tones.length).toBe(n);
    s.player.stop(); // safe twice
    expect(s.calls.filter((c) => c === 'stop')).toHaveLength(1);
  });

  it('a stop before the audio is ready silences it as soon as it is', async () => {
    const s = setup();
    s.player.start(90, null);
    s.player.stop();
    s.ok();
    await s.flush();
    expect(s.calls.filter((c) => c === 'stop').length).toBeGreaterThanOrEqual(1);
    expect(s.tones).toEqual([]);
  });

  it('stop() with nothing running does nothing', () => {
    const s = setup();
    s.player.stop();
    expect(s.calls).toEqual([]);
    expect(s.player.state().phase).toBe('idle');
  });

  it('ends one beat after the voice ended, at the planned length of a beat with no voice, and at BEAT_MAX_MS at the latest', async () => {
    const a = setup();
    a.player.start(60, null);
    a.ok();
    await a.flush();
    a.advance(5000);
    a.player.speechEnded();
    a.advance(beatMs(60) - 100);
    expect(a.player.state().phase).toBe('running');
    a.advance(200);
    expect(a.player.state().phase).toBe('stopped');

    const b = setup();
    b.player.start(60, 3000);
    b.advance(2900);
    expect(b.player.state().phase).toBe('running');
    b.advance(200);
    expect(b.player.state().phase).toBe('stopped');

    const c = setup();
    c.player.start(60, null);
    for (let t = 0; t < BEAT_MAX_MS + 2000; t += 1000) c.advance(1000);
    expect(c.player.state().phase).toBe('stopped');
  });

  it('plan() gives a beat that waited for a voice a length to end at, but never one shorter than it has already played', () => {
    const s = setup();
    s.player.start(60, null);
    s.advance(10_000);
    s.player.plan(2000);
    s.advance(100);
    expect(s.player.state().phase).toBe('stopped');
  });

  it('can be started again after it stopped', () => {
    const s = setup({ audio: 'none' });
    s.player.start(90, 1000);
    s.advance(1100);
    expect(s.player.state().phase).toBe('stopped');
    s.player.start(90, 1000);
    expect(s.player.state().phase).toBe('running');
    expect(s.player.state().marker).toBe(0);
  });
});

describe('P-beat: for any sequence of ticks, mutes and unmutes', () => {
  it('sounds are scheduled once each, in order, within the cap, never while muted, never after a stop, and the marker is in range', async () => {
    const op = fc.oneof(
      fc.record({ k: fc.constant('advance'), ms: fc.integer({ min: 1, max: 400 }) }),
      fc.record({ k: fc.constant('mute'), on: fc.boolean() }),
    );
    await fc.assert(
      fc.asyncProperty(fc.double({ min: 40, max: 160, noNaN: true }), fc.array(op, { maxLength: 60 }), fc.boolean(), async (bpm, ops, stopAtEnd) => {
        const s = setup();
        s.player.start(bpm, null);
        s.ok();
        await s.flush();
        let muted = false;
        for (const o of ops) {
          if (o.k === 'advance') {
            const before = s.tones.length;
            s.advance(o.ms);
            if (muted) expect(s.tones.length).toBe(before);
          } else {
            muted = o.on;
            s.player.setMuted(o.on);
          }
          const m = s.player.state().marker;
          expect(m).toBeGreaterThanOrEqual(0);
          expect(m).toBeLessThan(BEAT_MARKERS);
        }
        const times = s.tones.map((t) => t.at);
        expect(new Set(times).size).toBe(times.length);
        expect([...times].sort((a, b) => a - b)).toEqual(times);
        for (const t of s.tones) {
          expect(t.gain).toBeLessThanOrEqual(BEAT_MAX_GAIN);
          expect(t.gain).toBeGreaterThanOrEqual(0);
        }
        if (stopAtEnd) {
          s.player.stop();
          const n = s.tones.length;
          s.advance(BEAT_LOOKAHEAD_MS * 3);
          expect(s.tones.length).toBe(n);
        }
      }),
    );
  });
});

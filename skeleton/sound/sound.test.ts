// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CUE_GAIN, TONE_DUR_MAX_MS, TONE_DUR_MIN_MS, TONE_FREQ_MAX_HZ, TONE_FREQ_MIN_HZ } from '../constants';
import { setDiagnosticSink } from '../diagnostic';
import { CUE_TONES, SOUND_CUE_NAMES, cueCaption } from './cues';
import type { SoundCueName } from './cues';
import { isMotionReduced } from './motion';
import { createSoundOutput, toneFor } from './output';
import type { AudioContextLike } from './output';

interface Beep { type: string; freq: number; start: number; stop: number; peak: number; gainRamps: [number, number][] }

/** A fake audio context that records every tone, so no sound is made and no browser is needed. */
function fakeContext(state = 'running', resumeOk = true): { ctx: AudioContextLike; beeps: Beep[]; closed: () => boolean; resumed: () => number } {
  const beeps: Beep[] = [];
  let closed = false;
  let resumed = 0;
  const ctx: AudioContextLike = {
    state,
    currentTime: 10,
    destination: {},
    resume: () => (resumed++, resumeOk ? Promise.resolve() : Promise.reject(new Error('blocked'))),
    close: () => ((closed = true), Promise.resolve()),
    createGain: () => {
      const ramps: [number, number][] = [];
      return { connect: () => undefined, gain: { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: (v: number, t: number) => void ramps.push([v, t]) }, __ramps: ramps } as never;
    },
    createOscillator: () => {
      const b: Beep = { type: '', freq: 0, start: -1, stop: -1, peak: 0, gainRamps: [] };
      beeps.push(b);
      return {
        connect: () => undefined,
        set type(v: string) { b.type = v; },
        get type() { return b.type; },
        frequency: { set value(v: number) { b.freq = v; } },
        start: (t?: number) => void (b.start = t ?? 0),
        stop: (t?: number) => void (b.stop = t ?? 0),
      } as never;
    },
  };
  return { ctx, beeps, closed: () => closed, resumed: () => resumed };
}
const quiet = (f: () => void): void => {
  const prev = setDiagnosticSink(() => undefined);
  try { f(); } finally { setDiagnosticSink(prev); }
};
const cueArb = fc.constantFrom(...SOUND_CUE_NAMES);

describe('cue captions (R19, Req 4.9)', () => {
  it('gives every cue a non-empty caption, each different, and nothing else', () => {
    expect([...SOUND_CUE_NAMES].sort()).toEqual(['click', 'end', 'grab', 'hit', 'move']);
    const captions = SOUND_CUE_NAMES.map(cueCaption);
    for (const c of captions) expect(c.trim().length).toBeGreaterThan(0);
    expect(new Set(captions).size).toBe(SOUND_CUE_NAMES.length);
    expect(cueCaption('hit')).toBe('Ouch!');
  });

  it('keeps every tone soft, short and audible', () => {
    for (const n of SOUND_CUE_NAMES) {
      const t = CUE_TONES[n];
      expect(t.freqHz).toBeGreaterThanOrEqual(100);
      expect(t.freqHz).toBeLessThanOrEqual(2000);
      expect(t.durMs).toBeGreaterThanOrEqual(20); // the counter click (screens-look) is 25 ms
      expect(t.durMs).toBeLessThanOrEqual(400);
    }
    expect(CUE_TONES).toEqual({ grab: { freqHz: 880, durMs: 90 }, hit: { freqHz: 160, durMs: 160 }, move: { freqHz: 440, durMs: 40 }, end: { freqHz: 260, durMs: 300 }, click: { freqHz: 1200, durMs: 25 } });
    expect(cueCaption('click')).toBe('Click');
    expect(CUE_GAIN).toBe(0.15);
  });
});

describe('sound output (R19, Req 4.7)', () => {
  it('is off by default, and while disabled play never makes an audio context', () => {
    fc.assert(
      fc.property(fc.array(cueArb, { maxLength: 30 }), (cues) => {
        let made = 0;
        const out = createSoundOutput({ makeContext: () => (made++, fakeContext().ctx) });
        expect(out.enabled()).toBe(false);
        for (const c of cues) out.play(c);
        out.setEnabled(false);
        for (const c of cues) out.play(c);
        expect(made).toBe(0);
      }),
    );
  });

  it('makes no audio context until the first play, even after being switched on', () => {
    let made = 0;
    const out = createSoundOutput({ makeContext: () => (made++, fakeContext().ctx) });
    out.setEnabled(true);
    expect(made).toBe(0);
    out.play('grab');
    out.play('hit');
    expect(made).toBe(1);
  });

  it('plays one soft sine tone per cue with the cue\'s frequency and length', () => {
    fc.assert(
      fc.property(cueArb, (name: SoundCueName) => {
        const f = fakeContext();
        const out = createSoundOutput({ makeContext: () => f.ctx });
        out.setEnabled(true);
        out.play(name);
        expect(f.beeps).toHaveLength(1);
        const b = f.beeps[0] as Beep;
        expect(b.type).toBe('sine');
        expect(b.freq).toBe(CUE_TONES[name].freqHz);
        expect(b.start).toBe(10);
        expect(b.stop).toBeGreaterThan(10 + CUE_TONES[name].durMs / 1000 - 1e-9);
        expect(b.stop).toBeLessThan(10 + CUE_TONES[name].durMs / 1000 + 0.05);
      }),
    );
  });

  it('is silent again when switched off, and releases the audio context', () => {
    const f = fakeContext();
    const out = createSoundOutput({ makeContext: () => f.ctx });
    out.setEnabled(true);
    out.play('move');
    out.setEnabled(false);
    expect(f.closed()).toBe(true);
    out.play('move');
    expect(f.beeps).toHaveLength(1);
  });

  it('is silent and does not throw when no audio context can be made, and tries again on the next play', () => {
    quiet(() => {
      let tries = 0;
      const out = createSoundOutput({ makeContext: () => { tries++; throw new Error('no audio'); } });
      out.setEnabled(true);
      expect(() => out.play('hit')).not.toThrow();
      expect(() => out.play('hit')).not.toThrow();
      expect(tries).toBe(2);
    });
  });

  it('is silent and does not throw when the browser keeps the context suspended', async () => {
    const f = fakeContext('suspended', false);
    const out = createSoundOutput({ makeContext: () => f.ctx });
    out.setEnabled(true);
    expect(() => out.play('grab')).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(f.beeps).toHaveLength(0);
    expect(f.resumed()).toBe(1);
    expect(f.closed()).toBe(true);
  });

  it('never throws whatever the sequence of calls', () => {
    quiet(() =>
      fc.assert(
        fc.property(fc.array(fc.oneof(cueArb, fc.boolean()), { maxLength: 40 }), fc.constantFrom('ok', 'throws', 'suspended'), (ops, mode) => {
          const out = createSoundOutput({ makeContext: () => { if (mode === 'throws') throw new Error('x'); return fakeContext(mode === 'suspended' ? 'suspended' : 'running').ctx; } });
          for (const op of ops) typeof op === 'boolean' ? out.setEnabled(op) : out.play(op);
          out.close();
          expect(out.enabled()).toBe(false);
        }),
      ),
    );
  });

  it('without an AudioContext in the page, the default maker fails quietly', () => {
    quiet(() => {
      const out = createSoundOutput();
      out.setEnabled(true);
      expect(() => out.play('end')).not.toThrow();
    });
  });
});

describe('motion setting', () => {
  it('is reduced when the page says so, and when the browser asks', () => {
    const doc = document.implementation.createHTMLDocument('x');
    expect(isMotionReduced(doc)).toBe(false);
    doc.documentElement.dataset['reducedMotion'] = 'true';
    expect(isMotionReduced(doc)).toBe(true);
    doc.documentElement.dataset['reducedMotion'] = 'false';
    expect(isMotionReduced(doc)).toBe(false);
  });

  it('follows the browser query when the page mark is absent', () => {
    const doc = document.implementation.createHTMLDocument('x');
    Object.defineProperty(doc, 'defaultView', { value: { matchMedia: () => ({ matches: true }) } });
    expect(isMotionReduced(doc)).toBe(true);
  });
});

describe('P115 (Skeleton part): playTone', () => {
  const number = fc.oneof(fc.double({ noNaN: false }), fc.integer({ min: -5000, max: 5000 }), fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, 80, 2000, 20, 1000));

  it('holds any pitch and length inside the named limits, and a value that is not a number to the lowest', () => {
    fc.assert(fc.property(number, number, (f, d) => {
      const t = toneFor(f, d);
      expect(t.freqHz).toBeGreaterThanOrEqual(TONE_FREQ_MIN_HZ);
      expect(t.freqHz).toBeLessThanOrEqual(TONE_FREQ_MAX_HZ);
      expect(t.durMs).toBeGreaterThanOrEqual(TONE_DUR_MIN_MS);
      expect(t.durMs).toBeLessThanOrEqual(TONE_DUR_MAX_MS);
      if (f >= TONE_FREQ_MIN_HZ && f <= TONE_FREQ_MAX_HZ) expect(t.freqHz).toBe(f);
      if (d >= TONE_DUR_MIN_MS && d <= TONE_DUR_MAX_MS) expect(t.durMs).toBe(d);
    }));
    expect(toneFor(Number.NaN, Number.NaN)).toEqual({ freqHz: TONE_FREQ_MIN_HZ, durMs: TONE_DUR_MIN_MS });
    expect(toneFor(Infinity, Infinity)).toEqual({ freqHz: TONE_FREQ_MAX_HZ, durMs: TONE_DUR_MAX_MS });
  });

  it('schedules one soft sine tone of that pitch for each call while sound is on, and none while it is off', () => {
    fc.assert(fc.property(fc.array(fc.tuple(number, number), { maxLength: 6 }), fc.boolean(), (calls, enabled) => {
      const f = fakeContext();
      const out = createSoundOutput({ makeContext: () => f.ctx });
      out.setEnabled(enabled);
      for (const [fr, du] of calls) out.playTone(fr, du);
      expect(f.beeps).toHaveLength(enabled ? calls.length : 0);
      if (enabled) {
        f.beeps.forEach((b, i) => {
          const t = toneFor(calls[i]![0], calls[i]![1]);
          expect(b.type).toBe('sine');
          expect(b.freq).toBe(t.freqHz);
          expect(b.stop - b.start).toBeGreaterThanOrEqual(t.durMs / 1000);
        });
      }
    }));
  });

  it('never throws when the audio context cannot be made, and tries again next time', () => {
    quiet(() => {
      let tries = 0;
      const out = createSoundOutput({ makeContext: () => { tries++; throw new Error('no audio'); } });
      out.setEnabled(true);
      expect(() => out.playTone(440, 300)).not.toThrow();
      expect(() => out.playTone(440, 300)).not.toThrow();
      expect(tries).toBe(2);
    });
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BEAT_FADE_IN_MS, BEAT_MARKERS, BEAT_MAX_BPM, BEAT_MAX_GAIN, BEAT_MAX_MS, BEAT_MIN_BPM, BEAT_TICK_GAIN_FRAC } from '../constants';
import { beatEvents, beatMs, beatShouldStop, fadeFactor, markerAt, textBeatLengthMs, toneGain, validBpm } from './beat';

// The pure beat model (app-ghostwriter tasks 8.2, 8.6). No audio, no clock.

const bpmArb = fc.double({ min: BEAT_MIN_BPM, max: BEAT_MAX_BPM, noNaN: true });
const timeArb = fc.double({ min: 0, max: 120_000, noNaN: true });

describe('validBpm', () => {
  const table: [unknown, number | null][] = [
    [BEAT_MIN_BPM, BEAT_MIN_BPM],
    [BEAT_MAX_BPM, BEAT_MAX_BPM],
    [90, 90],
    [BEAT_MIN_BPM - 0.01, null],
    [BEAT_MAX_BPM + 0.01, null],
    [0, null],
    [-90, null],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
    ['90', null],
    [null, null],
    [undefined, null],
    [{}, null],
  ];
  it.each(table)('%j gives %j', (v, want) => expect(validBpm(v)).toBe(want));
});

describe('the pattern (Req 11.3)', () => {
  it('a beat is never faster than three visual changes a second', () => {
    expect(BEAT_MAX_BPM / 60).toBeLessThan(3);
    expect(beatMs(BEAT_MAX_BPM)).toBeGreaterThan(1000 / 3);
  });

  it('has a steady low pulse on every beat and a lighter tick halfway between, for every tempo', () => {
    fc.assert(
      fc.property(bpmArb, (bpm) => {
        const step = beatMs(bpm);
        const events = beatEvents(bpm, 0, step * 8 + 1);
        const pulses = events.filter((e) => e.kind === 'pulse');
        const ticks = events.filter((e) => e.kind === 'tick');
        expect(pulses).toHaveLength(9);
        pulses.forEach((p, k) => expect(p.timeMs).toBeCloseTo(k * step, 6));
        ticks.forEach((t, k) => expect(t.timeMs).toBeCloseTo(k * step + step / 2, 6));
        for (const p of pulses) expect(p.level).toBe(1);
        for (const t of ticks) expect(t.level).toBe(BEAT_TICK_GAIN_FRAC);
        expect(BEAT_TICK_GAIN_FRAC).toBeLessThan(1);
        expect(Math.min(...pulses.map((p) => p.freqHz))).toBeLessThan(Math.min(...ticks.map((t) => t.freqHz))); // the pulse is the low sound
      }),
    );
  });

  it('beat times are strictly increasing and inside the window, and the marker is in range', () => {
    fc.assert(
      fc.property(bpmArb, timeArb, fc.double({ min: 0, max: 20_000, noNaN: true }), (bpm, from, len) => {
        const events = beatEvents(bpm, from, from + len);
        let last = -Infinity;
        for (const e of events) {
          expect(e.timeMs).toBeGreaterThan(last);
          last = e.timeMs;
          expect(e.timeMs).toBeGreaterThanOrEqual(from);
          expect(e.timeMs).toBeLessThan(from + len);
          expect(Number.isInteger(e.marker)).toBe(true);
          expect(e.marker).toBeGreaterThanOrEqual(0);
          expect(e.marker).toBeLessThan(BEAT_MARKERS);
        }
      }),
    );
  });

  it('two windows side by side give the same sounds as one window over both', () => {
    fc.assert(
      fc.property(bpmArb, timeArb, fc.double({ min: 0, max: 5000, noNaN: true }), fc.double({ min: 0, max: 5000, noNaN: true }), (bpm, from, a, b) => {
        const whole = beatEvents(bpm, from, from + a + b);
        const parts = [...beatEvents(bpm, from, from + a), ...beatEvents(bpm, from + a, from + a + b)];
        expect(parts).toEqual(whole);
      }),
    );
  });

  it('an empty or backwards window has no sounds', () => {
    expect(beatEvents(90, 100, 100)).toEqual([]);
    expect(beatEvents(90, 200, 100)).toEqual([]);
    expect(beatEvents(90, Number.NaN, 100)).toEqual([]);
  });

  it('the marker at a sound\'s time is the sound\'s own marker, and the marker cycles through all of them', () => {
    fc.assert(
      fc.property(bpmArb, (bpm) => {
        for (const e of beatEvents(bpm, 0, beatMs(bpm) * 12)) {
          // A tick is half a beat after its pulse and belongs to the same beat as the pulse.
          expect(markerAt(bpm, e.timeMs + 1e-6)).toBe(e.marker);
        }
        const seen = new Set(Array.from({ length: BEAT_MARKERS * 2 }, (_, k) => markerAt(bpm, k * beatMs(bpm) + 1)));
        expect(seen.size).toBe(BEAT_MARKERS);
      }),
    );
  });

  it('markerAt is always in range, whatever the time', () => {
    fc.assert(
      fc.property(bpmArb, fc.oneof(timeArb, fc.double({ min: -1e6, max: 1e6, noNaN: false })), (bpm, t) => {
        const m = markerAt(bpm, t);
        expect(Number.isInteger(m)).toBe(true);
        expect(m).toBeGreaterThanOrEqual(0);
        expect(m).toBeLessThan(BEAT_MARKERS);
      }),
    );
  });
});

describe('the fade-in and the volume cap (Req 11.6)', () => {
  it('the fade starts at 0, rises in a line, reaches 1 at BEAT_FADE_IN_MS, and never leaves 0 to 1', () => {
    expect(fadeFactor(0)).toBe(0);
    expect(fadeFactor(-5)).toBe(0);
    expect(fadeFactor(Number.NaN)).toBe(0);
    expect(fadeFactor(BEAT_FADE_IN_MS / 2)).toBeCloseTo(0.5, 9);
    expect(fadeFactor(BEAT_FADE_IN_MS)).toBe(1);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100_000, noNaN: true }), fc.double({ min: 0, max: 100_000, noNaN: true }), (a, b) => {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        expect(fadeFactor(lo)).toBeLessThanOrEqual(fadeFactor(hi));
        expect(fadeFactor(hi)).toBeLessThanOrEqual(1);
        expect(fadeFactor(lo)).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('no sound is ever louder than the cap, the first sound starts below it, and the gain never falls as the fade rises for equal levels', () => {
    expect(BEAT_MAX_GAIN).toBeLessThan(1);
    fc.assert(
      fc.property(bpmArb, (bpm) => {
        const events = beatEvents(bpm, 0, 60_000);
        for (const e of events) {
          const g = toneGain(e);
          expect(g).toBeGreaterThanOrEqual(0);
          expect(g).toBeLessThanOrEqual(BEAT_MAX_GAIN);
        }
        const first = events[0];
        expect(first?.timeMs).toBe(0);
        expect(toneGain(first as (typeof events)[number])).toBeLessThan(BEAT_MAX_GAIN); // the first pulse is at time 0, where the fade is 0
        expect(toneGain(first as (typeof events)[number])).toBe(0);
        const pulses = events.filter((e) => e.kind === 'pulse').map(toneGain);
        for (let i = 1; i < pulses.length; i++) expect(pulses[i] as number).toBeGreaterThanOrEqual(pulses[i - 1] as number);
        const late = events.find((e) => e.kind === 'pulse' && e.timeMs >= BEAT_FADE_IN_MS) as (typeof events)[number];
        expect(toneGain(late)).toBeCloseTo(BEAT_MAX_GAIN, 9);
      }),
    );
  });
});

describe('textBeatLengthMs', () => {
  it('follows the text length at a reading pace, at least one bar and at most BEAT_MAX_MS', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 600 }), bpmArb, (text, bpm) => {
        const ms = textBeatLengthMs(text, bpm);
        expect(ms).toBeGreaterThanOrEqual(Math.min(BEAT_MAX_MS, beatMs(bpm) * BEAT_MARKERS));
        expect(ms).toBeLessThanOrEqual(BEAT_MAX_MS);
      }),
    );
    expect(textBeatLengthMs('', 90)).toBeCloseTo(beatMs(90) * BEAT_MARKERS, 9);
    expect(textBeatLengthMs('x'.repeat(100_000), 90)).toBe(BEAT_MAX_MS);
  });
});

describe('beatShouldStop (the stop rule, Req 11.4)', () => {
  const base = { elapsedMs: 5000, bpm: 90, stopRequested: false, speechEndedAtMs: null, plannedMs: null };
  it('goes on while nothing says stop', () => expect(beatShouldStop(base)).toBe(false));
  it('stops when asked', () => expect(beatShouldStop({ ...base, stopRequested: true })).toBe(true));
  it('stops at BEAT_MAX_MS whatever else', () => {
    expect(beatShouldStop({ ...base, elapsedMs: BEAT_MAX_MS - 1 })).toBe(false);
    expect(beatShouldStop({ ...base, elapsedMs: BEAT_MAX_MS })).toBe(true);
    expect(beatShouldStop({ ...base, elapsedMs: Number.NaN })).toBe(true);
  });
  it('stops one beat after the voice ended', () => {
    const end = { ...base, speechEndedAtMs: 4000 };
    expect(beatShouldStop({ ...end, elapsedMs: 4000 + beatMs(90) - 1 })).toBe(false);
    expect(beatShouldStop({ ...end, elapsedMs: 4000 + beatMs(90) })).toBe(true);
  });
  it('stops when the planned length of a beat with no voice is over', () => {
    expect(beatShouldStop({ ...base, plannedMs: 5001 })).toBe(false);
    expect(beatShouldStop({ ...base, plannedMs: 5000 })).toBe(true);
  });
  it('once it says stop it keeps saying stop as time goes on', () => {
    fc.assert(
      fc.property(
        bpmArb,
        fc.boolean(),
        fc.option(timeArb, { nil: null }),
        fc.option(timeArb, { nil: null }),
        timeArb,
        fc.double({ min: 0, max: 10_000, noNaN: true }),
        (bpm, stopRequested, speechEndedAtMs, plannedMs, t, later) => {
          const at = (e: number) => beatShouldStop({ elapsedMs: e, bpm, stopRequested, speechEndedAtMs, plannedMs });
          if (at(t)) expect(at(t + later)).toBe(true);
        },
      ),
    );
  });
});

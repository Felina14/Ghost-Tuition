// Air Braille's Interpreter against the Skeleton's own normalisation and host (app-braille tasks 4.4 to 4.6). It lives in the host `tests/` folder, not in
// apps/braille, because it must read Skeleton internals (`normalise`, the Interpreter host, the event validator), which an App is not allowed to import.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FRAME_MS, dotsOf, maskFrame, renderChords, run, unionDots, type ChordSpec } from '../apps/braille/tests/helpers';
import { EVENT_TYPES, interpreter } from '../apps/braille/interpreter';
import { DOTS } from '../apps/braille/patterns';
import { createHost, hostStep } from '../skeleton/interpreter/host';
import type { HostInput } from '../skeleton/interpreter/host';
import { validateAppEvent } from '../skeleton/interpreter/validate';
import { normalise } from '../skeleton/tracker/normalise';
import type { AppEvent, InterpreterInput } from '../skeleton/index';

type FrameInput = Extract<InterpreterInput, { kind: 'frame' }>;

/** The frame as the Skeleton's real normalisation makes it from the raw landmarks. */
const normalised = (input: FrameInput): FrameInput => {
  const r = normalise(input.raw, 'hand');
  if (!r.ok) throw new Error('not normalisable');
  return { ...input, normalised: r.frame };
};

const arbChord: fc.Arbitrary<ChordSpec> = fc
  .record({ length: fc.integer({ min: 6, max: 30 }), dots: fc.uniqueArray(fc.constantFrom(...DOTS), { minLength: 1, maxLength: 6 }) })
  .map(({ length, dots }) => ({ length, spans: dots.map((dot) => ({ dot, start: 0, end: length })) }));

describe('P9: translation and scale through the Skeleton normalisation (Req 3.2, 19.10)', () => {
  it('reads the same Finger_States and events whatever the hands\' position and size in the image', () => {
    const wrist = fc.tuple(fc.double({ min: 0.1, max: 0.9, noNaN: true }), fc.double({ min: 0.3, max: 0.9, noNaN: true }));
    fc.assert(
      fc.property(arbChord, wrist, wrist, fc.double({ min: 0.06, max: 0.4, noNaN: true }), (chord, lw, rw, scale) => {
        const base = renderChords([chord]).inputs.map((i) => normalised(i as FrameInput));
        const moved = renderChords([chord], 3, 8, { leftWrist: lw, rightWrist: rw, scale }).inputs.map((i) => normalised(i as FrameInput));
        const a = run(base);
        const b = run(moved);
        expect(b.events).toEqual(a.events);
        expect(b.state).toEqual(a.state);
        expect(a.events.map(dotsOf)).toEqual([unionDots(chord)]);
      }),
    );
  });

  it('is the same picture the Skeleton normalises to: the test frames and the real normalisation agree', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 63 }), fc.double({ min: 0.06, max: 0.4, noNaN: true }), (mask, scale) => {
        const f = maskFrame(0, mask, { scale, leftWrist: [0.25, 0.6], rightWrist: [0.75, 0.55] });
        const real = normalised(f).normalised;
        if (real.mode !== 'hand' || f.normalised.mode !== 'hand') throw new Error('hand frames expected');
        for (const side of ['left', 'right'] as const) {
          const a = real.hands[side] ?? [];
          const b = f.normalised.hands[side] ?? [];
          expect(a).toHaveLength(21);
          a.forEach((p, i) => {
            expect(Math.abs(p.x - (b[i]?.x ?? Number.NaN))).toBeLessThan(1e-9);
            expect(Math.abs(p.y - (b[i]?.y ?? Number.NaN))).toBeLessThan(1e-9);
          });
        }
      }),
    );
  });
});

describe('through the Interpreter host (Req 8.1, 8.2, 8.4)', () => {
  const feed = (inputs: readonly HostInput[]) => {
    let host = createHost('braille', interpreter);
    const events: AppEvent[] = [];
    for (const input of inputs) {
      const out = hostStep(host, input);
      host = out.host;
      events.push(...out.events);
    }
    return { host, events };
  };
  const hold = (frames: number, flagged: ReadonlySet<number> = new Set()): FrameInput[] => {
    const out: FrameInput[] = [];
    for (let i = 0; i < 4; i++) out.push(maskFrame(i * FRAME_MS, 0));
    for (let i = 0; i < frames; i++) out.push(maskFrame((4 + i) * FRAME_MS, 0b001001, flagged.has(i) ? { flags: { right: 'overlap' } } : {}));
    for (let i = 0; i < 8; i++) out.push(maskFrame((4 + frames + i) * FRAME_MS, 0));
    return out;
  };

  it('flags a chord whose frames the host dropped for a flagged hand for longer than GAP_FLAG_MS, and not for less', () => {
    fc.assert(
      fc.property(fc.integer({ min: 5, max: 25 }), fc.integer({ min: 0, max: 8 }), (from, count) => {
        const flagged = new Set(Array.from({ length: count }, (_, k) => from + k));
        const { events } = feed(hold(40, flagged));
        const done = events.filter((e) => e.type === 'chord-complete');
        expect(done).toHaveLength(1);
        expect(done[0]?.payload).toEqual({ dots: [1, 4], flagged: (count + 1) * FRAME_MS > 150 });
      }),
    );
  });

  it('drops an open chord when the lesson is suspended, emits nothing for it, and reads the next chord fresh after resume', () => {
    const open = hold(40).slice(0, 20);
    const next = renderChords([{ length: 8, spans: [{ dot: 2, start: 0, end: 8 }] }]).inputs.map((i) => (i.kind === 'frame' ? { ...i, t: i.t + 10000, normalised: { ...i.normalised, t: i.t + 10000 } } : i));
    const { host, events } = feed([...open, { kind: 'suspend' }, { kind: 'resume' }, ...next]);
    expect(events.map((e) => e.payload)).toEqual([{ dots: [2], flagged: false }]);
    expect(host.phase).toBe('Idle');
  });

  it('ignores keys while suspended, so a key released during a pause cannot stay stuck down', () => {
    const { events } = feed([
      { kind: 'key', t: 0, key: 'f' },
      { kind: 'suspend' },
      { kind: 'key-up', t: 5, key: 'f' },
      { kind: 'resume' },
      { kind: 'key', t: 10, key: 'j' },
      { kind: 'key-up', t: 20, key: 'j' },
    ]);
    expect(events.map((e) => e.payload)).toEqual([{ dots: [4], flagged: false }]);
  });

  it('has every event it emits accepted by the Skeleton event validator, and nothing it declares is rejected', () => {
    const { events } = feed([
      { kind: 'key', t: 0, key: 'r' },
      { kind: 'key', t: 1, key: 'h' },
      { kind: 'key', t: 2, key: 'f' },
      { kind: 'key-up', t: 3, key: 'f' },
      { kind: 'key', t: 10, key: 'j' },
      { kind: 'key-up', t: 10 + 7000, key: 'j' },
    ]);
    expect(events.map((e) => e.type)).toEqual(['repeat', 'hand-guide', 'chord-complete', 'chord-discarded']);
    for (const e of events) expect(validateAppEvent(e, EVENT_TYPES).ok).toBe(true);
  });

  it('never throws, from any mix of frames, keys and key-ups', () => {
    const arbInput: fc.Arbitrary<HostInput> = fc.oneof(
      fc.tuple(fc.integer({ min: 0, max: 20000 }), fc.integer({ min: 0, max: 63 })).map(([t, m]) => maskFrame(t, m)),
      fc.tuple(fc.integer({ min: 0, max: 20000 }), fc.string({ maxLength: 2 }), fc.boolean()).map(([t, k, repeat]): HostInput => ({ kind: 'key', t, key: k, ...(repeat ? { repeat: true as const } : {}) })),
      fc.tuple(fc.integer({ min: 0, max: 20000 }), fc.constantFrom('f', 'd', 's', 'j', 'k', 'l', 'x')).map(([t, k]): HostInput => ({ kind: 'key-up', t, key: k })),
      fc.constantFrom<HostInput>({ kind: 'suspend' }, { kind: 'resume' }),
    );
    fc.assert(
      fc.property(fc.array(arbInput, { maxLength: 60 }), (inputs) => {
        let host = createHost('braille', interpreter);
        for (const input of inputs) {
          const out = hostStep(host, input);
          expect(out.faulted).toBe(false);
          host = out.host;
        }
      }),
    );
  });
});

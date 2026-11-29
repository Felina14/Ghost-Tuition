import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { InterpreterInput } from '../../../skeleton/index';
import { CHORD_MAX_MS, CHORD_RELEASE_MS, FINGER_REST_REACH, GAP_FLAG_MS, TAP_DEBOUNCE_MS, TAP_DOWN_DEPTH, TAP_UP_DEPTH } from '../constants';
import { FINGER_UP, fingerStep, interpreter, tapDepth, type FingerTrack } from '../interpreter';
import { DOTS, KEY_OF_DOT, fromMask, type Dot } from '../patterns';
import { completes, dotsOf, frame, FRAME_MS, handPoints, key, keyUp, maskFrame, renderChords, run, unionDots, type ChordSpec, type Depths, type Emitted } from './helpers';

const FINGER_DOWN: FingerTrack = { state: 'down', candidate: null, candidateSince: 0, candidateFrames: 0 };
const types = (events: readonly Emitted[]): string[] => events.map((e) => e.event.type);

// ---- generators -------------------------------------------------------------------------------------------------

/** A chord in the air. Every finger is down for at least three frames; the first finger spans the whole chord, so no frame inside it has every finger up. */
const arbChord = (maxLength = 60): fc.Arbitrary<ChordSpec> =>
  fc
    .record({ length: fc.integer({ min: 6, max: maxLength }), dots: fc.uniqueArray(fc.constantFrom(...DOTS), { minLength: 1, maxLength: 6 }) })
    .chain(({ length, dots }) => {
      const [first, ...rest] = dots as [Dot, ...Dot[]];
      const span = fc.integer({ min: 0, max: length - 3 }).chain((start) => fc.integer({ min: start + 3, max: length }).map((end) => ({ start, end })));
      return fc.tuple(...rest.map(() => span)).map((others) => ({
        length,
        spans: [{ dot: first, start: 0, end: length }, ...others.map((o, i) => ({ dot: rest[i] as Dot, start: o.start, end: o.end }))],
      }));
    });

const arbMask = fc.integer({ min: 1, max: 63 });

// ---- Tap_Detector -----------------------------------------------------------------------------------------------

describe('tapDepth (Req 3.2)', () => {
  it('recovers the wanted depth from the landmarks, for every finger', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 2 }), (depth, which) => {
        const depths: [number, number, number] = [0, 0, 0];
        depths[which] = depth;
        const d = tapDepth(handPoints(depths as Depths), (['index', 'middle', 'ring'] as const)[which] as 'index');
        expect(d).not.toBeNull();
        expect(Math.abs((d as number) - depth)).toBeLessThan(1e-9);
      }),
    );
  });

  it('is 0 for a finger longer than rest, 1 for a fingertip on its knuckle, and null for a hand it cannot read', () => {
    const pts = handPoints([0, 0, 0]);
    const long = pts.map((p, i) => (i === 8 ? { ...p, y: p.y - 2 } : p));
    expect(tapDepth(long, 'index')).toBe(0);
    expect(tapDepth(handPoints([1, 1, 1]), 'ring')).toBeCloseTo(1, 9);
    expect(tapDepth(pts.slice(0, 20), 'index')).toBeNull();
    expect(tapDepth(pts.map((p, i) => (i === 12 ? { ...p, x: Number.NaN } : p)), 'middle')).toBeNull();
    expect(tapDepth(pts.map((p, i) => (i === 5 ? { ...p, y: Number.POSITIVE_INFINITY } : p)), 'index')).toBeNull();
  });

  it('does not read z, and reads only distances inside one hand (translation of the whole hand changes nothing)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: -50, max: 50, noNaN: true }), fc.double({ min: -50, max: 50, noNaN: true }), fc.double({ min: -3, max: 3, noNaN: true }), (depth, dx, dy, dz) => {
        const pts = handPoints([depth, depth, depth]);
        const moved = pts.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z + dz }));
        for (const f of ['index', 'middle', 'ring'] as const) expect(Math.abs((tapDepth(moved, f) as number) - (tapDepth(pts, f) as number))).toBeLessThan(1e-9);
      }),
    );
  });
});

describe('P7: hysteresis and debounce (Req 3.3, 3.4, 19.8)', () => {
  const inBand = fc.double({ min: TAP_UP_DEPTH + 1e-6, max: TAP_DOWN_DEPTH - 1e-6, noNaN: true });

  it('never changes a finger state while depths stay between TAP_UP_DEPTH and TAP_DOWN_DEPTH', () => {
    fc.assert(
      fc.property(fc.constantFrom(FINGER_UP, FINGER_DOWN), fc.array(fc.tuple(inBand, fc.integer({ min: 1, max: 200 })), { minLength: 1, maxLength: 40 }), (start, steps) => {
        let track = start;
        let t = 0;
        for (const [depth, dt] of steps) {
          t += dt;
          track = fingerStep(track, depth, t);
          expect(track.state).toBe(start.state);
        }
      }),
    );
  });

  it('ignores a single frame of spike, up or down, whatever its time', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10000 }), fc.integer({ min: 1, max: 400 }), (t0, dt) => {
        let up = fingerStep(FINGER_UP, 0.9, t0);
        up = fingerStep(up, 0, t0 + dt);
        expect(up.state).toBe('up');
        let down = fingerStep(FINGER_DOWN, 0, t0);
        down = fingerStep(down, 0.9, t0 + dt);
        expect(down.state).toBe('down');
      }),
    );
  });

  it('ignores two agreeing frames closer than TAP_DEBOUNCE_MS, and accepts two spanning at least that long', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10000 }), fc.integer({ min: 0, max: TAP_DEBOUNCE_MS - 1 }), fc.integer({ min: TAP_DEBOUNCE_MS, max: 400 }), (t0, short, long) => {
        const shortSpan = fingerStep(fingerStep(FINGER_UP, 0.9, t0), 0.9, t0 + short);
        expect(shortSpan.state).toBe('up');
        const longSpan = fingerStep(fingerStep(FINGER_UP, 0.9, t0), 0.9, t0 + long);
        expect(longSpan.state).toBe('down');
        const lift = fingerStep(fingerStep(FINGER_DOWN, 0, t0), 0, t0 + long);
        expect(lift.state).toBe('up');
      }),
    );
  });

  it('forgets a candidate when the wanted state goes back to the settled one', () => {
    let track = fingerStep(FINGER_UP, 0.9, 0);
    track = fingerStep(track, 0.0, 10);
    track = fingerStep(track, 0.9, 100);
    expect(track.state).toBe('up'); // the second 0.9 is a fresh first frame
    expect(fingerStep(track, 0.9, 150).state).toBe('down');
  });
});

// ---- chords in the air ------------------------------------------------------------------------------------------

describe('P4, P5, P6: chords in the air (Req 3.5 to 3.9, 19.5, 19.6, 19.7)', () => {
  it('completes each chord once, with the union of its dots whatever the order of downs and the early lifts, and not before every finger is up', () => {
    fc.assert(
      fc.property(fc.array(arbChord(), { minLength: 1, maxLength: 4 }), (chords) => {
        const r = renderChords(chords);
        const { events } = run(r.inputs);
        expect(types(events)).toEqual(chords.map(() => 'chord-complete'));
        completes(events).forEach((e, i) => {
          const chord = chords[i] as ChordSpec;
          expect(dotsOf(e)).toEqual(unionDots(chord));
          expect(e.event.payload['flagged']).toBe(false);
          expect(dotsOf(e).length).toBeGreaterThan(0);
          // Nothing while any finger is down: the event comes after the first frame with every finger up (P5), and within a few frames of it.
          expect(e.at).toBeGreaterThanOrEqual(r.lifts[i] as number);
          expect(e.at).toBeLessThanOrEqual((r.lifts[i] as number) + 6);
        });
      }),
    );
  });

  it('emits no event of any kind however long a chord is held (up to the discard limit), and one event when it lifts', () => {
    fc.assert(
      fc.property(arbChord(100), (chord) => {
        const r = renderChords([chord]);
        const { events } = run(r.inputs.slice(0, r.lifts[0] as number));
        expect(events).toEqual([]); // everything up to the last frame with a finger down
        expect(completes(run(r.inputs).events)).toHaveLength(1);
      }),
    );
  });

  it('emits no event for a finger that is down for one frame only', () => {
    fc.assert(
      fc.property(fc.constantFrom(...DOTS), fc.integer({ min: 2, max: 8 }), (dot, rest) => {
        const inputs: InterpreterInput[] = [];
        for (let i = 0; i < rest; i++) inputs.push(maskFrame(inputs.length * FRAME_MS, 0));
        inputs.push(maskFrame(inputs.length * FRAME_MS, 1 << (dot - 1)));
        for (let i = 0; i < rest; i++) inputs.push(maskFrame(inputs.length * FRAME_MS, 0));
        expect(run(inputs).events).toEqual([]);
      }),
    );
  });

  it('lets a finger that lands within CHORD_RELEASE_MS of the last one lifting join the same chord', () => {
    // Dot 1 down for 5 frames, then every finger up for one frame (50 ms, less than CHORD_RELEASE_MS), then dot 4 down for 5 frames.
    expect(FRAME_MS).toBeLessThan(CHORD_RELEASE_MS);
    const masks = [0, 0, 1, 1, 1, 1, 1, 0, 8, 8, 8, 8, 8, 0, 0, 0, 0, 0, 0];
    const { events } = run(masks.map((m, i) => maskFrame(i * FRAME_MS, m)));
    expect(types(events)).toEqual(['chord-complete']);
    expect(dotsOf(events[0] as Emitted)).toEqual([1, 4]);
  });

  it('keeps two chords apart when the gap between them lasts at least CHORD_RELEASE_MS', () => {
    const masks = [0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 8, 8, 8, 8, 0, 0, 0, 0, 0];
    const { events } = run(masks.map((m, i) => maskFrame(i * FRAME_MS, m)));
    expect(events.map((e) => dotsOf(e))).toEqual([[1], [4]]);
  });

  it('opens a chord with several fingers that go down in the same frame', () => {
    fc.assert(
      fc.property(arbMask, (mask) => {
        const masks = [0, 0, mask, mask, mask, mask, 0, 0, 0, 0, 0, 0];
        const { events } = run(masks.map((m, i) => maskFrame(i * FRAME_MS, m)));
        expect(events.map((e) => dotsOf(e))).toEqual([fromMask(mask)]);
      }),
    );
  });
});

// ---- chords on keys ---------------------------------------------------------------------------------------------

const arbKeyChord = fc
  .record({
    dots: fc.shuffledSubarray([...DOTS], { minLength: 1, maxLength: 6 }),
    ups: fc.infiniteStream(fc.nat()),
    gaps: fc.array(fc.integer({ min: 1, max: 200 }), { minLength: 12, maxLength: 12 }),
    repeats: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 6, maxLength: 6 }),
    upper: fc.boolean(),
  })
  .map(({ dots, ups, gaps, repeats, upper }) => {
    const name = (d: Dot): string => (upper ? KEY_OF_DOT[d].toUpperCase() : KEY_OF_DOT[d]);
    const inputs: InterpreterInput[] = [];
    let t = 1000;
    let g = 0;
    const tick = (): number => (t += gaps[g++ % gaps.length] as number);
    dots.forEach((d, i) => {
      inputs.push(key(tick(), name(d)));
      for (let r = 0; r < (repeats[i] as number); r++) inputs.push(key(tick(), name(d), true)); // operating-system auto-repeat
      if (r0(ups, i)) inputs.push(key(tick(), name(d))); // a key that is already down, with no repeat flag
    });
    const order = [...dots];
    const stream = ups[Symbol.iterator]();
    const shuffled: Dot[] = [];
    while (order.length > 0) shuffled.push(order.splice((stream.next().value as number) % order.length, 1)[0] as Dot);
    shuffled.forEach((d) => inputs.push(keyUp(tick(), name(d))));
    return { dots: [...dots].sort((a, b) => a - b), inputs };
  });
function r0(ups: Iterable<number>, i: number): boolean {
  let n = 0;
  for (const v of ups) {
    if (n++ === i + 100) return v % 3 === 0;
    if (n > i + 100) break;
  }
  return false;
}

describe('P4, P5, P10: chords on keys (Req 4.1 to 4.3, 19.5, 19.6, 19.11)', () => {
  it('emits one chord-complete at the last key-up with the union of the keys, in either case, and no other event', () => {
    fc.assert(
      fc.property(arbKeyChord, ({ dots, inputs }) => {
        const { events } = run(inputs);
        expect(types(events)).toEqual(['chord-complete']);
        expect(dotsOf(events[0] as Emitted)).toEqual(dots);
        expect(events[0]?.event.payload['flagged']).toBe(false);
        expect(events[0]?.at).toBe(inputs.length - 1);
      }),
    );
  });

  it('gives the same payload for a chord on keys, in the air and with both at once (P10)', () => {
    fc.assert(
      fc.property(arbMask, (mask) => {
        const dots = fromMask(mask);
        const airMasks = [0, 0, 0, mask, mask, mask, mask, 0, 0, 0, 0, 0];
        const air = run(airMasks.map((m, i) => maskFrame(i * FRAME_MS, m))).events;
        const keys = run([...dots.map((d, i) => key(100 + i, KEY_OF_DOT[d])), ...dots.map((d, i) => keyUp(200 + i, KEY_OF_DOT[d]))]).events;
        // Half of the dots in the air and half on the keys, at once.
        const half = dots.filter((_, i) => i % 2 === 0);
        const rest = dots.filter((_, i) => i % 2 === 1);
        const airHalf = half.reduce((m, d) => m | (1 << (d - 1)), 0);
        const mixed: InterpreterInput[] = [];
        for (let i = 0; i < 12; i++) {
          const f = maskFrame(i * FRAME_MS, i >= 2 && i <= 7 ? airHalf : 0);
          if (i === 3) rest.forEach((d, k) => mixed.push(key(i * FRAME_MS + 1 + k, KEY_OF_DOT[d])));
          mixed.push(f);
          if (i === 5) rest.forEach((d, k) => mixed.push(keyUp(i * FRAME_MS + 1 + k, KEY_OF_DOT[d])));
        }
        const m = run(mixed).events;
        for (const got of [air, keys, m]) {
          expect(types(got)).toEqual(['chord-complete']);
          expect(got[0]?.event.payload).toEqual({ dots, flagged: false });
        }
      }),
    );
  });

  it('ignores every other key and leaves the state exactly as it was', () => {
    const others = fc.string({ minLength: 0, maxLength: 4 }).filter((k) => !['f', 'd', 's', 'j', 'k', 'l', 'r', 'h'].includes(k.toLowerCase()));
    fc.assert(
      fc.property(others, fc.boolean(), (k, down) => {
        const s0 = interpreter.initial();
        const out = interpreter.step(s0, down ? key(5, k) : keyUp(5, k));
        expect(out.events).toEqual([]);
        expect(out.state).toBe(s0);
      }),
    );
  });

  it('turns R and H into repeat and hand-guide events, once, and not on an auto-repeat', () => {
    for (const [k, type] of [['r', 'repeat'], ['R', 'repeat'], ['h', 'hand-guide'], ['H', 'hand-guide']] as const) {
      const first = interpreter.step(interpreter.initial(), key(0, k));
      expect(first.events).toEqual([{ type, payload: {} }]);
      expect(interpreter.step(interpreter.initial(), key(0, k, true)).events).toEqual([]);
      expect(first.state.chord).toBeNull(); // they never start a chord
    }
  });

  it('does not complete a chord from the key-up of a key that was never down', () => {
    expect(run([keyUp(10, 'f'), keyUp(20, 'j')]).events).toEqual([]);
  });
});

// ---- discards ---------------------------------------------------------------------------------------------------

describe('P6, P27: a chord held too long is discarded (Req 3.9, 3.10)', () => {
  const arbProgram = fc.array(fc.record({ mask: arbMask, hold: fc.oneof(fc.integer({ min: 50, max: CHORD_MAX_MS }), fc.integer({ min: CHORD_MAX_MS + 1, max: 12000 })) }), { minLength: 1, maxLength: 5 });

  it('on keys: one discard and no complete for a hold above CHORD_MAX_MS, one complete otherwise, and the next chord works', () => {
    fc.assert(
      fc.property(arbProgram, (program) => {
        const inputs: InterpreterInput[] = [];
        let t = 0;
        for (const { mask, hold } of program) {
          const dots = fromMask(mask);
          dots.forEach((d, i) => inputs.push(key(t + i, KEY_OF_DOT[d])));
          dots.forEach((d, i) => inputs.push(keyUp(t + hold - (dots.length - 1) + i, KEY_OF_DOT[d]))); // the last key goes up exactly `hold` ms after the first went down
          t += hold + 1000;
        }
        const { events } = run(inputs);
        expect(types(events)).toEqual(program.map((p) => (p.hold > CHORD_MAX_MS ? 'chord-discarded' : 'chord-complete')));
        const kept = program.filter((p) => p.hold <= CHORD_MAX_MS);
        expect(completes(events).map(dotsOf)).toEqual(kept.map((p) => fromMask(p.mask)));
        for (const e of events) if (e.event.type === 'chord-discarded') expect(e.event.payload).toEqual({ reason: 'too-long' });
      }),
    );
  });

  it('in the air: a hand resting down gives one discard, no complete, and the next chord after it lifts works', () => {
    fc.assert(
      fc.property(fc.integer({ min: CHORD_MAX_MS / FRAME_MS + 5, max: 190 }), arbChord(), (held, next) => {
        const resting: ChordSpec = { length: held, spans: [{ dot: 2, start: 0, end: held }] };
        const r = renderChords([resting, next], 6);
        const { events } = run(r.inputs);
        expect(types(events)).toEqual(['chord-discarded', 'chord-complete']);
        expect(dotsOf(events[1] as Emitted)).toEqual(unionDots(next));
        const discardAt = events[0]?.at as number;
        expect(discardAt).toBeLessThan(r.lifts[0] as number); // it is discarded while the hand still rests, not when it lifts
        expect((discardAt - (r.starts[0] as number) - 1) * FRAME_MS).toBeGreaterThan(CHORD_MAX_MS - FRAME_MS);
      }),
    );
  });

  it('does not reopen a chord from a finger that is still down after a discard until everything has lifted', () => {
    const held = CHORD_MAX_MS / FRAME_MS + 20;
    const masks = [...Array(3).fill(0), ...Array(held).fill(1), ...Array(10).fill(1), ...Array(10).fill(0)];
    const { events } = run(masks.map((m, i) => maskFrame(i * FRAME_MS, m as number)));
    expect(types(events)).toEqual(['chord-discarded']);
  });

  it('counts a hold of exactly CHORD_MAX_MS as a chord, not a discard', () => {
    const { events } = run([key(0, 'f'), keyUp(CHORD_MAX_MS, 'f')]);
    expect(types(events)).toEqual(['chord-complete']);
  });
});

// ---- anatomy ----------------------------------------------------------------------------------------------------

describe('P8: anatomy, mirroring and labels (Req 3.1, 19.9)', () => {
  const chordFor = (mask: number): ChordSpec => ({ length: 8, spans: fromMask(mask).map((dot) => ({ dot, start: 0, end: 8 })) });
  const swap = (d: Dot): Dot => (d <= 3 ? ((d + 3) as Dot) : ((d - 3) as Dot));

  it('gives the same dots for a mirrored picture with the anatomical labels kept', () => {
    fc.assert(
      fc.property(arbMask, (mask) => {
        const plain = run(renderChords([chordFor(mask)]).inputs).events;
        const mirrored = run(renderChords([chordFor(mask)], 3, 8, { mirror: true }).inputs).events;
        expect(mirrored.map(dotsOf)).toEqual(plain.map(dotsOf));
        expect(plain.map(dotsOf)).toEqual([fromMask(mask)]);
      }),
    );
  });

  it('swaps dots 1, 2, 3 with dots 4, 5, 6 when the two hands exchange labels', () => {
    fc.assert(
      fc.property(arbMask, (mask) => {
        const swapped = run(renderChords([chordFor(mask)], 3, 8, { swapLabels: true }).inputs).events;
        expect(swapped.map(dotsOf)).toEqual([fromMask(mask).map(swap).sort((a, b) => a - b)]);
      }),
    );
  });

  it('reads the left hand as dots 1 to 3 and the right hand as dots 4 to 6, finger by finger', () => {
    const fingers: readonly [Depths, Depths][] = [];
    expect(fingers).toEqual([]);
    for (const [i, name] of (['index', 'middle', 'ring'] as const).entries()) {
      const depth: [number, number, number] = [0, 0, 0];
      depth[i] = 0.6;
      const frames = (left: Depths | null, right: Depths | null): InterpreterInput[] => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => frame(k * FRAME_MS, k >= 2 && k <= 6 ? left : [0, 0, 0], k >= 2 && k <= 6 ? right : [0, 0, 0]));
      expect(dotsOf(run(frames(depth as unknown as Depths, [0, 0, 0])).events[0] as Emitted), `left ${name}`).toEqual([i + 1]);
      expect(dotsOf(run(frames([0, 0, 0], depth as unknown as Depths)).events[0] as Emitted), `right ${name}`).toEqual([i + 4]);
    }
  });
});

// ---- gaps and flags ---------------------------------------------------------------------------------------------

describe('P28: a gap inside an air chord flags it (Req 8.2, 8.3)', () => {
  const hold = (frames: number, dropFrom: number, dropCount: number) => {
    const inputs: InterpreterInput[] = [];
    for (let i = 0; i < 4; i++) inputs.push(maskFrame(i * FRAME_MS, 0));
    for (let i = 0; i < frames; i++) if (i < dropFrom || i >= dropFrom + dropCount) inputs.push(maskFrame((4 + i) * FRAME_MS, 0b1001));
    for (let i = 0; i < 8; i++) inputs.push(maskFrame((4 + frames + i) * FRAME_MS, 0));
    return inputs;
  };

  it('flags the chord when the frames before a frame are more than GAP_FLAG_MS apart, and not at or below it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 5, max: 25 }), fc.integer({ min: 0, max: 8 }), (dropFrom, dropCount) => {
        const { events } = run(hold(40, dropFrom, dropCount));
        expect(types(events)).toEqual(['chord-complete']);
        const gap = (dropCount + 1) * FRAME_MS;
        expect(events[0]?.event.payload['flagged']).toBe(gap > GAP_FLAG_MS);
        expect(dotsOf(events[0] as Emitted)).toEqual([1, 4]);
      }),
    );
  });

  it('does not flag a gap that comes before the chord starts or after it has completed', () => {
    const masks = [0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const times = masks.map((_, i) => i * FRAME_MS + (i >= 4 ? 400 : 0) + (i >= 12 ? 900 : 0)); // gaps of 450 ms before and 950 ms after
    const { events } = run(masks.map((m, i) => maskFrame(times[i] as number, m)));
    expect(types(events)).toEqual(['chord-complete']);
    expect(events[0]?.event.payload['flagged']).toBe(false);
  });

  it('flags a chord when a delivered frame lacks a hand while an air finger is down, and still emits it', () => {
    const inputs: InterpreterInput[] = [];
    for (let i = 0; i < 3; i++) inputs.push(maskFrame(i * FRAME_MS, 0));
    for (let i = 3; i < 8; i++) inputs.push(maskFrame(i * FRAME_MS, 1));
    inputs.push(frame(8 * FRAME_MS, [0.6, 0, 0], null)); // the right hand is missing
    for (let i = 9; i < 20; i++) inputs.push(maskFrame(i * FRAME_MS, 0));
    const { events } = run(inputs);
    expect(types(events)).toEqual(['chord-complete']);
    expect(events[0]?.event.payload).toEqual({ dots: [1], flagged: true });
  });

  it('never flags a chord made on keys alone, however long the frames stop or however often a hand is missing (Req 6.9)', () => {
    fc.assert(
      fc.property(arbMask, fc.integer({ min: 200, max: 3000 }), (mask, gap) => {
        const dots = fromMask(mask);
        const inputs: InterpreterInput[] = [maskFrame(0, 0), maskFrame(50, 0)];
        dots.forEach((d, i) => inputs.push(key(60 + i, KEY_OF_DOT[d])));
        inputs.push(frame(100, [0, 0, 0], null)); // a hand is missing
        inputs.push(maskFrame(100 + gap, 0)); // and frames stop for a while
        dots.forEach((d, i) => inputs.push(keyUp(110 + gap + i, KEY_OF_DOT[d])));
        const { events } = run(inputs);
        expect(events.map((e) => e.event.payload)).toEqual([{ dots, flagged: false }]);
      }),
    );
  });

  it('ignores a frame that arrives out of order and frames that are not hand frames', () => {
    const s = run([maskFrame(100, 0)]).state;
    const out = interpreter.step(s, maskFrame(50, 1));
    expect(out.state).toBe(s);
    expect(out.events).toEqual([]);
    for (const input of [{ kind: 'attempt-end', t: 1 }, { kind: 'transcript', t: 1, transcript: { text: 'a', language: 'en-US', source: 'typed', timestamp: 1 } }] as InterpreterInput[]) {
      expect(interpreter.step(s, input).state).toBe(s);
    }
    const body = { ...maskFrame(200, 1), normalised: { mode: 'body' as const, t: 200, confidence: 1, pose: [] } };
    expect(interpreter.step(s, body).state).toBe(s);
  });
});

// ---- pause, determinism, indicators ------------------------------------------------------------------------------

describe('P11 (Interpreter part): a pause drops the chord with no event (Req 6.9, 8.1, 8.2, 8.4)', () => {
  it('drops an open air chord, an open key chord and any blocked state, and the next chord is judged fresh', () => {
    fc.assert(
      fc.property(arbChord(), arbChord(), fc.integer({ min: 4, max: 30 }), (a, b, cut) => {
        const ra = renderChords([a]);
        const before = ra.inputs.slice(0, Math.min(cut, (ra.lifts[0] as number) - 1));
        const opened = run(before).state;
        const reset = interpreter.resetGesture(opened);
        expect(interpreter.inProgress(reset)).toBe(false);
        expect(reset).toEqual(interpreter.initial());
        // After the pause the same machine reads the next chord alone, offset in time.
        const rb = renderChords([b]);
        const shifted = rb.inputs.map((i) => (i.kind === 'frame' ? maskFrameAt(i, 100000) : i));
        const { events } = run(shifted, reset);
        expect(events.map(dotsOf)).toEqual([unionDots(b)]);
      }),
    );
  });

  it('drops a key chord on pause, and a key-up that arrives after it changes nothing', () => {
    const open = run([key(0, 'f'), key(1, 'j')]).state;
    expect(interpreter.inProgress(open)).toBe(true);
    const reset = interpreter.resetGesture(open);
    expect(run([keyUp(10, 'f'), keyUp(11, 'j')], reset).events).toEqual([]);
  });
});
function maskFrameAt(input: Extract<InterpreterInput, { kind: 'frame' }> | InterpreterInput, shift: number): InterpreterInput {
  if (input.kind !== 'frame') return input;
  return { ...input, t: input.t + shift, normalised: { ...input.normalised, t: input.t + shift }, raw: { ...input.raw, t: input.t + shift } };
}

describe('P14 (Interpreter part): determinism (Req 3.12, 8.7, 19.15)', () => {
  it('gives the same events and state for the same inputs, and the state is plain data', () => {
    fc.assert(
      fc.property(fc.array(arbChord(30), { minLength: 1, maxLength: 3 }), arbKeyChord, (chords, keys) => {
        const inputs = [...renderChords(chords).inputs, ...keys.inputs.map((i) => ({ ...i, t: i.t + 100000 }))];
        const a = run(inputs);
        const b = run(inputs);
        expect(b.events).toEqual(a.events);
        expect(b.state).toEqual(a.state);
        expect(JSON.parse(JSON.stringify(a.state))).toEqual(a.state);
        expect(JSON.parse(JSON.stringify(a.events))).toEqual(a.events);
      }),
    );
  });

  it('declares exactly the event types it emits, and each payload is plain JSON', () => {
    expect([...interpreter.eventTypes].sort()).toEqual(['chord-complete', 'chord-discarded', 'hand-guide', 'repeat']);
    fc.assert(
      fc.property(fc.array(arbChord(30), { minLength: 1, maxLength: 2 }), (chords) => {
        for (const e of run(renderChords(chords).inputs).events) expect(interpreter.eventTypes).toContain(e.event.type);
      }),
    );
  });
});

describe('indicators and the committed part', () => {
  it('shows the merged dots of fingers and keys, and commits nothing', () => {
    const s = run([key(0, 'f'), key(1, 'l')]).state;
    expect(interpreter.indicators?.(s)).toEqual({ dot1: true, dot2: false, dot3: false, dot4: false, dot5: false, dot6: true });
    expect(interpreter.committed(s)).toEqual({});
    const air = run([0, 0, 0b110, 0b110, 0b110].map((m, i) => maskFrame(i * FRAME_MS, m))).state;
    expect(interpreter.indicators?.(air)).toEqual({ dot1: false, dot2: true, dot3: true, dot4: false, dot5: false, dot6: false });
  });

  it('has the constants it relies on in the order the design needs', () => {
    expect(TAP_UP_DEPTH).toBeLessThan(TAP_DOWN_DEPTH);
    expect(FINGER_REST_REACH.index).toBeGreaterThan(0);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../clock';
import { RECORDING_FRAME_RATE_HZ } from '../constants';
import type { HandsOf, NormalisedFrame, Point3 } from '../types/frame';
import type { Recording, RecordingFrame } from '../types/lesson';
import { parseRecording } from './parse';
import { createRecorder } from './recorder';
import { serializeRecording } from './serialize';

const p = (x: number, y = 0, z = 0): Point3 => ({ x, y, z });
const body = (x: number): NormalisedFrame => ({ mode: 'body', t: 0, confidence: 1, pose: [p(x), p(x + 1)] });
const handFrame = (x: number): NormalisedFrame => ({ mode: 'hand', t: 0, confidence: 1, hands: { left: [p(x)] } });
function fakeClock(): Clock & { set(t: number): void } {
  let t = 0;
  return { now: () => t, set: (n) => { t = n; } };
}

describe('Recorder', () => {
  it('stopping with zero frames returns the empty error', () => {
    const r = createRecorder(fakeClock(), 'body');
    r.start();
    expect(r.stop()).toEqual({ ok: false, error: 'Recording is empty' });
    r.push(body(1)); // delivered but never sampled
    expect(r.stop().ok).toBe(false);
  });

  it('samples the latest frame with times relative to the start, and reports count and duration', () => {
    const clock = fakeClock();
    clock.set(1000);
    const r = createRecorder(clock, 'body');
    r.start();
    r.push(body(1));
    clock.set(1050);
    r.sample();
    r.push(body(2));
    clock.set(1100);
    r.sample();
    clock.set(1150);
    r.sample(); // nearest-previous: frame 2 again
    const s = r.stop();
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.frameCount).toBe(3);
    expect(s.durationMs).toBe(150);
    expect(s.recording.frames.map((f) => f.t)).toEqual([50, 100, 150]);
    expect(s.recording.frames.map((f) => f.pose?.[0]?.x)).toEqual([1, 2, 2]);
    expect(s.recording).toMatchObject({ formatVersion: 1, frameRate: RECORDING_FRAME_RATE_HZ, mode: 'body', hasGap: false });
  });

  it('writes the mode it was created with and ignores frames of another mode', () => {
    const r = createRecorder(fakeClock(), 'hand');
    r.start();
    expect(r.push(body(1))).toBe(false);
    expect(r.push(handFrame(1))).toBe(true);
    r.sample();
    const s = r.stop();
    expect(s.ok && s.recording.mode).toBe('hand');
    expect(s.ok && s.recording.frames[0]?.hands?.left).toEqual([p(1)]);
    expect(s.ok && s.recording.frames[0]?.pose).toBeUndefined();
  });

  it('discards frames while paused, marks a gap, and never samples a pre-pause frame after resume', () => {
    const clock = fakeClock();
    const r = createRecorder(clock, 'body');
    r.start();
    r.push(body(1));
    clock.set(50);
    r.sample();
    r.setPaused(true);
    expect(r.push(body(2))).toBe(false);
    clock.set(100);
    r.sample();
    r.setPaused(false);
    clock.set(150);
    r.sample(); // no frame since resume: nothing recorded
    r.push(body(3));
    clock.set(200);
    r.sample();
    const s = r.stop();
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.recording.hasGap).toBe(true);
    expect(s.recording.frames.map((f) => f.pose?.[0]?.x)).toEqual([1, 3]);
  });

  it('a pause with no frames at all still marks the gap', () => {
    const r = createRecorder(fakeClock(), 'body');
    r.start();
    r.push(body(1));
    r.sample();
    r.setPaused(true);
    r.setPaused(false);
    const s = r.stop();
    expect(s.ok && s.recording.hasGap).toBe(true);
  });

  it('a recording without a pause has no gap; start resets everything', () => {
    const r = createRecorder(fakeClock(), 'body');
    r.start();
    r.setPaused(true);
    r.start();
    r.push(body(1));
    r.sample();
    const s = r.stop();
    expect(s.ok && s.recording.hasGap).toBe(false);
    r.start();
    expect(r.stop().ok).toBe(false);
  });

  it('turns -0 into 0 so the saved file round-trips', () => {
    const r = createRecorder(fakeClock(), 'body');
    r.start();
    r.push({ mode: 'body', t: 0, confidence: 1, pose: [p(-0, -0, -0)] });
    r.sample();
    const s = r.stop();
    if (!s.ok) throw new Error('empty');
    expect(Object.is(s.recording.frames[0]?.pose?.[0]?.x, 0)).toBe(true);
    expect(parseRecording(serializeRecording(s.recording))).toEqual({ ok: true, recording: s.recording });
  });
});

describe('parseRecording errors name the field and position', () => {
  const good = (): Record<string, any> => ({
    formatVersion: 1,
    frameRate: 20,
    mode: 'body',
    hasGap: false,
    frames: [{ t: 0, pose: [p(0), p(1)] }, { t: 50, pose: [p(0), p(1)], hands: { left: [p(0)] }, face: [p(2)] }],
  });
  const err = (doc: unknown) => {
    const r = parseRecording(typeof doc === 'string' ? doc : JSON.stringify(doc));
    if (r.ok) throw new Error('expected error');
    return r.error;
  };

  it('accepts a valid recording', () => {
    expect(parseRecording(JSON.stringify(good())).ok).toBe(true);
  });
  it('malformed JSON and non-object root', () => {
    expect(err('{nope')).toMatchObject({ path: '', message: expect.stringContaining('Malformed JSON') });
    expect(err('[]').path).toBe('');
  });
  it('unsupported format version names the value', () => {
    const e = err({ ...good(), formatVersion: 2 });
    expect(e.path).toBe('formatVersion');
    expect(e.message).toContain('2');
    expect(err({ ...good(), formatVersion: undefined }).path).toBe('formatVersion');
  });
  it('unknown mode names the value', () => {
    const e = err({ ...good(), mode: 'foot' });
    expect(e.path).toBe('mode');
    expect(e.message).toContain('"foot"');
  });
  it('header fields', () => {
    expect(err({ ...good(), frameRate: 0 }).path).toBe('frameRate');
    expect(err({ ...good(), hasGap: 'no' }).path).toBe('hasGap');
    expect(err({ ...good(), frames: {} }).path).toBe('frames');
  });
  it('missing and non-finite landmark values give frame and landmark position', () => {
    const missing = good();
    delete missing['frames'][1].pose[1].y;
    expect(err(missing).path).toBe('frames[1].pose[1].y');
    const text = JSON.stringify(good()).replace('"x":2', '"x":1e999');
    expect(err(text).path).toBe('frames[1].face[0].x');
    const str = good();
    str['frames'][0].pose[0].z = 'a';
    expect(err(str).path).toBe('frames[0].pose[0].z');
    const hole = good();
    hole['frames'][1].hands.left = [null];
    expect(err(hole).path).toBe('frames[1].hands.left[0]');
  });
  it('mode-specific frame content and time order', () => {
    const noPose = good();
    delete noPose['frames'][0].pose;
    expect(err(noPose).path).toBe('frames[0].pose');
    const hand = { ...good(), mode: 'hand', frames: [{ t: 0, pose: [p(0)], hands: { left: [p(0)] } }] };
    expect(err(hand).path).toBe('frames[0].pose');
    expect(err({ ...hand, frames: [{ t: 0 }] }).path).toBe('frames[0].hands');
    const back = good();
    back['frames'][1].t = -1;
    expect(err(back).path).toBe('frames[1].t');
    back['frames'][0].t = 100;
    back['frames'][1].t = 50;
    expect(err(back).message).toContain('earlier');
  });
});

// Generators: finite numbers only, no -0 (JSON text cannot carry it).
const num = fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => (Object.is(x, -0) ? 0 : x));
const pt: fc.Arbitrary<Point3> = fc.record({ x: num, y: num, z: num });
const pts = fc.array(pt, { minLength: 1, maxLength: 5 });
const handsArb: fc.Arbitrary<HandsOf<Point3>> = fc
  .record({ left: fc.option(pts, { nil: undefined }), right: fc.option(pts, { nil: undefined }) })
  .filter((h) => h.left !== undefined || h.right !== undefined)
  .map((h) => ({ ...(h.left ? { left: h.left } : {}), ...(h.right ? { right: h.right } : {}) }));
const bodyFrameArb = fc.record({ pose: pts, hands: fc.option(handsArb, { nil: undefined }), face: fc.option(pts, { nil: undefined }) });
const recording: fc.Arbitrary<Recording> = fc
  .tuple(fc.constantFrom('body' as const, 'hand' as const), fc.boolean(), fc.double({ min: 0.5, max: 120, noNaN: true }), fc.array(fc.double({ min: 0, max: 500, noNaN: true }), { maxLength: 8 }))
  .chain(([mode, hasGap, frameRate, gaps]) => {
    const ts: number[] = [];
    let t = 0;
    for (const g of gaps) ts.push((t += g));
    const frame = (time: number): fc.Arbitrary<RecordingFrame> =>
      mode === 'body'
        ? bodyFrameArb.map((f) => ({ t: time, pose: f.pose, ...(f.hands ? { hands: f.hands } : {}), ...(f.face ? { face: f.face } : {}) }))
        : handsArb.map((hands) => ({ t: time, hands }));
    return fc.tuple(...ts.map(frame)).map((frames): Recording => ({ formatVersion: 1, frameRate, mode, hasGap, frames }));
  });

describe('P13 recording round trip', () => {
  it('parse(serialize(r)) equals r', () => {
    fc.assert(
      fc.property(recording, (r) => {
        const parsed = parseRecording(serializeRecording(r));
        expect(parsed).toEqual({ ok: true, recording: r });
      }),
    );
  });

  it('the Author Mode saved file round-trips: recorder output, saved, loaded', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ dt: fc.integer({ min: 0, max: 200 }), frame: pts }), { minLength: 1, maxLength: 10 }), (steps) => {
        const clock = fakeClock();
        const rec = createRecorder(clock, 'body');
        rec.start();
        let t = 0;
        for (const s of steps) {
          t += s.dt;
          clock.set(t);
          rec.push({ mode: 'body', t, confidence: 1, pose: s.frame });
          rec.sample();
        }
        const stopped = rec.stop();
        if (!stopped.ok) return false;
        expect(parseRecording(serializeRecording(stopped.recording))).toEqual({ ok: true, recording: stopped.recording });
        return true;
      }),
    );
  });
});

describe('P14 print-parse-print stability', () => {
  it('serialize(parse(text)) equals text for serializer output', () => {
    fc.assert(
      fc.property(recording, (r) => {
        const text = serializeRecording(r);
        const parsed = parseRecording(text);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(serializeRecording(parsed.recording)).toBe(text);
      }),
    );
  });

  it('writes keys in the canonical order', () => {
    const text = serializeRecording({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, face: [p(1)], hands: { right: [p(2)], left: [p(3)] }, pose: [p(4)] }] });
    expect(Object.keys(JSON.parse(text))).toEqual(['formatVersion', 'frameRate', 'mode', 'hasGap', 'frames']);
    const f = JSON.parse(text).frames[0];
    expect(Object.keys(f)).toEqual(['t', 'pose', 'hands', 'face']);
    expect(Object.keys(f.hands)).toEqual(['left', 'right']);
    expect(Object.keys(f.pose[0])).toEqual(['x', 'y', 'z']);
    expect(text.endsWith('\n')).toBe(true);
  });
});

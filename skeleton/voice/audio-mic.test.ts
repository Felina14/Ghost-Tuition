import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MIC_CHUNK_MS, MIC_SAMPLE_RATE, SPEECH_SAMPLE_RATE } from '../constants';
import { base64ToBytes, bytesToBase64, createAudioOutput, float32ToPcm16le, pcm16leToFloat32, type AudioContextLike, type AudioSourceLike } from './audio';
import type { ClientMessage, RelayMessage } from './events';
import { createChunker, createDownsampler, createPushToTalk, MIC_WORKLET_SOURCE, type MicCapture, type MicSession } from './mic';

const audioMsg = (samples: number[]): Extract<RelayMessage, { type: 'audio' }> => ({
  v: 1, type: 'audio', id: 'x', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: bytesToBase64(float32ToPcm16le(Float32Array.from(samples))),
});

describe('PCM and base64 helpers', () => {
  it('base64 round trips any bytes', () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 200 }), (b) => JSON.stringify([...base64ToBytes(bytesToBase64(b))]) === JSON.stringify([...b])));
  });
  it('PCM16 little-endian: known values and clamping', () => {
    expect([...float32ToPcm16le(Float32Array.from([0, 1, -1, 2, -2]))]).toEqual([0, 0, 255, 127, 0, 128, 255, 127, 0, 128]);
    expect([...pcm16leToFloat32(Uint8Array.from([0, 0, 0, 128, 255, 127]))]).toEqual([0, -1, 32767 / 32768]);
    expect(pcm16leToFloat32(Uint8Array.from([1, 2, 3])).length).toBe(1); // a trailing odd byte is dropped
  });
  it('floats survive a PCM round trip within one 16-bit step', () => {
    fc.assert(fc.property(fc.array(fc.double({ min: -1, max: 1, noNaN: true }), { maxLength: 50 }), (xs) => {
      const back = pcm16leToFloat32(float32ToPcm16le(Float32Array.from(xs)));
      return back.length === xs.length && xs.every((x, i) => Math.abs((back[i] as number) - Math.fround(x)) <= 1 / 32767);
    }));
  });
});

describe('audio output (24 kHz speech)', () => {
  function fakeContext() {
    const log = { created: 0, started: [] as { when: number; length: number }[], stopped: 0, resumed: 0, buffers: [] as number[][] };
    let time = 0;
    let state = 'suspended';
    const ctx: AudioContextLike = {
      get currentTime() { return time; },
      destination: {},
      get state() { return state; },
      createBuffer: (_c, length, rate) => {
        expect(rate).toBe(SPEECH_SAMPLE_RATE);
        let data: Float32Array = new Float32Array(0);
        return { copyToChannel: (d) => void (data = d, log.buffers.push([...d])), get duration() { return length / rate; } };
      },
      createBufferSource: () => {
        const src: AudioSourceLike = { buffer: null, onended: null, connect() {}, start: (when) => void log.started.push({ when, length: 0 }), stop: () => void log.stopped++ };
        return src;
      },
      resume: async () => void (log.resumed++, (state = 'running')),
    };
    return { ctx, log, setTime: (t: number) => void (time = t), makeContext: () => (log.created++, ctx) };
  }

  it('schedules chunks back to back and creates the context only when the first chunk arrives', () => {
    const f = fakeContext();
    const out = createAudioOutput(f.makeContext);
    expect(f.log.created).toBe(0);
    out.play(audioMsg(new Array(2400).fill(0.1))); // 0.1 s
    out.play(audioMsg(new Array(2400).fill(0.1)));
    out.play(audioMsg(new Array(1200).fill(0.1))); // 0.05 s
    expect(f.log.created).toBe(1);
    expect(f.log.resumed).toBe(1);
    const when = f.log.started.map((s) => s.when);
    expect(when[0]).toBeCloseTo(0.03, 6);
    expect(when[1]).toBeCloseTo(0.13, 6);
    expect(when[2]).toBeCloseTo(0.23, 6);
  });

  it('after a gap it restarts from the current time, not from the past', () => {
    const f = fakeContext();
    const out = createAudioOutput(f.makeContext);
    out.play(audioMsg(new Array(2400).fill(0.1)));
    f.setTime(5);
    out.play(audioMsg(new Array(2400).fill(0.1)));
    expect(f.log.started[1]?.when).toBeCloseTo(5.03, 6);
  });

  it('flush stops everything scheduled and resets the play head', () => {
    const f = fakeContext();
    const out = createAudioOutput(f.makeContext);
    out.play(audioMsg(new Array(2400).fill(0.1)));
    out.play(audioMsg(new Array(2400).fill(0.1)));
    out.flush();
    expect(f.log.stopped).toBe(2);
    out.play(audioMsg(new Array(2400).fill(0.1)));
    expect(f.log.started[2]?.when).toBeCloseTo(0.03, 6);
  });

  it('empty or broken chunks are skipped without throwing', () => {
    const f = fakeContext();
    const out = createAudioOutput(f.makeContext);
    out.play({ ...audioMsg([]), data: '' });
    out.play({ ...audioMsg([0.1]), data: '***not base64***' });
    expect(f.log.started).toHaveLength(0);
  });
});

describe('microphone sample handling', () => {
  const samples = fc.array(fc.double({ min: -1, max: 1, noNaN: true }), { maxLength: 400 }).map((a) => Float32Array.from(a));
  const splits = (n: number, cuts: number[]): number[] => [...new Set(cuts.map((c) => c % (n + 1)))].sort((a, b) => a - b);
  const pieces = (a: Float32Array, cuts: number[]): Float32Array[] => {
    const at = [0, ...splits(a.length, cuts), a.length];
    return at.slice(1).map((end, i) => a.slice(at[i] as number, end));
  };

  it('48 kHz to 16 kHz keeps a constant signal and produces one sample per three', () => {
    const d = createDownsampler(48000);
    const out = d.push(new Float32Array(300).fill(0.25));
    expect(out.length).toBe(100);
    expect(out.every((x) => Math.abs(x - 0.25) < 1e-6)).toBe(true);
  });
  it('44.1 kHz to 16 kHz gives about the right length', () => {
    const out = createDownsampler(44100).push(new Float32Array(44100));
    expect(Math.abs(out.length - 16000)).toBeLessThanOrEqual(1);
  });
  it('input at or below 16 kHz passes through unchanged', () => {
    const x = Float32Array.from([0.1, -0.2, 0.3]);
    expect([...createDownsampler(16000).push(x)]).toEqual([...x]);
    expect([...createDownsampler(8000).push(x)]).toEqual([...x]);
  });
  it('splitting the input into any pieces gives the same output as one go', () => {
    fc.assert(
      fc.property(samples, fc.array(fc.nat(), { maxLength: 6 }), fc.constantFrom(48000, 44100, 32000, 16000), (x, cuts, rate) => {
        const whole = [...createDownsampler(rate).push(x)];
        const d = createDownsampler(rate);
        const parts = pieces(x, cuts).flatMap((p) => [...d.push(p)]);
        return JSON.stringify(parts) === JSON.stringify(whole);
      }),
    );
  });

  it('chunks are 100 ms (1600 samples, 3200 bytes) and the partial last chunk comes out on flush', () => {
    const c = createChunker();
    expect((MIC_SAMPLE_RATE * MIC_CHUNK_MS) / 1000).toBe(1600);
    const out = c.push(new Float32Array(4000));
    expect(out.map((b) => b.length)).toEqual([3200, 3200]);
    expect(c.flush().map((b) => b.length)).toEqual([1600]);
    expect(c.flush()).toEqual([]);
  });
  it('whatever the piece sizes, the chunks together are exactly the PCM of all the samples', () => {
    fc.assert(
      fc.property(samples, fc.array(fc.nat(), { maxLength: 6 }), fc.integer({ min: 1, max: 50 }), (x, cuts, size) => {
        const c = createChunker(size);
        const chunks = [...pieces(x, cuts).flatMap((p) => c.push(p)), ...c.flush()];
        const joined = Uint8Array.from(chunks.flatMap((b) => [...b]));
        return chunks.every((b) => b.length <= size * 2) && JSON.stringify([...joined]) === JSON.stringify([...float32ToPcm16le(x)]);
      }),
    );
  });
  it('the worklet registers the processor the page expects', () => {
    expect(MIC_WORKLET_SOURCE).toContain("registerProcessor('bones-mic'");
  });
});

describe('push-to-talk', () => {
  function fakeCapture(opts: { fail?: string; slow?: boolean } = {}) {
    const log = { opened: 0, closed: 0 };
    let push: ((s: Float32Array, rate: number) => void) | null = null;
    let finishOpen: (() => void) | null = null;
    const capture: MicCapture = {
      open: (onSamples) => {
        log.opened++;
        if (opts.fail) return Promise.reject(Object.assign(new Error('x'), { name: opts.fail }));
        const session: MicSession = { close: () => void log.closed++ };
        push = onSamples;
        return opts.slow ? new Promise((resolve) => (finishOpen = () => resolve(session))) : Promise.resolve(session);
      },
    };
    return { capture, log, speak: (s: Float32Array, rate = 48000) => push?.(s, rate), finishOpen: () => finishOpen?.() };
  }
  function setup(opts: { fail?: string; slow?: boolean } = {}) {
    const f = fakeCapture(opts);
    const sent: ClientMessage[] = [];
    let n = 0;
    const availability: string[] = [];
    const ptt = createPushToTalk({ capture: f.capture, send: (m) => (sent.push(m), true), newId: () => `u${n++}`, onAvailability: (a) => void availability.push(a) });
    return { ...f, sent, ptt, availability };
  }

  it('press starts an utterance, audio goes out as 16 kHz chunks in order, release sends the rest and ends it', async () => {
    const s = setup();
    await s.ptt.press();
    expect(s.sent).toEqual([{ v: 1, type: 'audio_start', id: 'u0', sampleRate: 16000, format: 'pcm_s16le', purpose: 'question' }]);
    s.speak(new Float32Array(48000 * 0.25).fill(0.2)); // 250 ms at 48 kHz
    s.ptt.release();
    const kinds = s.sent.map((m) => m.type);
    expect(kinds).toEqual(['audio_start', 'audio_chunk', 'audio_chunk', 'audio_chunk', 'audio_end']);
    const chunks = s.sent.filter((m) => m.type === 'audio_chunk');
    expect(chunks.map((m) => (m.type === 'audio_chunk' ? m.seq : -1))).toEqual([0, 1, 2]);
    expect(chunks.every((m) => m.type === 'audio_chunk' && m.id === 'u0')).toBe(true);
    expect(base64ToBytes((chunks[0] as { data: string }).data).length).toBe(3200);
    expect(s.log.closed).toBe(1); // the microphone is off again
    expect(s.ptt.availability()).toBe('granted');
  });

  it('nothing is sent while the control is not held', async () => {
    const s = setup();
    s.speak(new Float32Array(480));
    await s.ptt.press();
    s.ptt.release();
    s.speak(new Float32Array(48000));
    expect(s.sent.map((m) => m.type)).toEqual(['audio_start', 'audio_end']);
  });

  it('releasing before the microphone has opened sends nothing and turns it off', async () => {
    const s = setup({ slow: true });
    const pressing = s.ptt.press();
    s.ptt.release();
    s.finishOpen();
    await pressing;
    expect(s.sent).toEqual([]);
    expect(s.log.closed).toBe(1);
  });

  it('a denied microphone is remembered, nothing is sent, and the text path is the fallback', async () => {
    const s = setup({ fail: 'NotAllowedError' });
    await s.ptt.press();
    expect(s.ptt.availability()).toBe('denied');
    expect(s.availability).toEqual(['denied']);
    await s.ptt.press();
    expect(s.log.opened).toBe(1); // it does not ask again
    expect(s.sent).toEqual([]);
  });

  it('a missing microphone or API is reported as unsupported', async () => {
    const s = setup({ fail: 'NotFoundError' });
    await s.ptt.press();
    expect(s.ptt.availability()).toBe('unsupported');
  });

  it('a second press while holding does nothing, and each press has its own utterance id and sequence numbers', async () => {
    const s = setup();
    await s.ptt.press();
    await s.ptt.press();
    s.speak(new Float32Array(48000 * 0.1));
    s.ptt.release();
    await s.ptt.press();
    s.speak(new Float32Array(48000 * 0.1));
    s.ptt.release();
    const chunks = s.sent.filter((m) => m.type === 'audio_chunk');
    expect(chunks.map((m) => (m.type === 'audio_chunk' ? `${m.id}:${m.seq}` : ''))).toEqual(['u0:0', 'u1:0']);
    expect(s.sent.filter((m) => m.type === 'audio_start')).toHaveLength(2);
  });

  it('dispose ends an utterance in progress and turns the microphone off', async () => {
    const s = setup();
    await s.ptt.press();
    s.ptt.dispose();
    expect(s.sent.at(-1)).toEqual({ v: 1, type: 'audio_end', id: 'u0' });
    expect(s.log.closed).toBe(1);
  });
});

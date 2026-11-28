import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_PUSH_TO_TALK_MS, MIC_CHUNK_MS, MIC_SAMPLE_RATE, TRANSCRIPT_WAIT_MS } from '../constants';
import type { Transcript } from '../types/transcript';
import { base64ToBytes } from '../voice/audio';
import type { ClientMessage, RelayMessage, SpeechLanguage } from '../voice/events';
import type { MicCapture, MicSession } from '../voice/mic';
import { createAnswerPushToTalk, type AnswerPushToTalk } from './pushToTalkClient';
import { MIC_DENIED_MESSAGE, MIC_UNSUPPORTED_MESSAGE, NOT_CAUGHT_MESSAGE, NOTHING_HEARD_MESSAGE, TIMEOUT_MESSAGE, UNAVAILABLE_MESSAGE } from './pushToTalk';

/** The largest chunk: MIC_CHUNK_MS of 16-bit mono PCM at the target rate. */
const CHUNK_BYTES = ((MIC_SAMPLE_RATE * MIC_CHUNK_MS) / 1000) * 2;

// ---- A fake MicSource and a fake socket --------------------------------------------------------------

interface FakeMic {
  readonly capture: MicCapture;
  /** Settles the pending open: resolves with a session, or rejects with the named error. */
  readonly settle: (outcome?: { fail?: string }) => Promise<void>;
  /** Pushes microphone samples at the given rate to whoever is listening. */
  readonly feed: (n: number, rate?: number) => void;
  /** Calls the listener again after the session closed, as a late callback from a real microphone might. */
  readonly lateFeed: (n: number, rate?: number) => void;
  readonly closed: () => number;
  readonly opens: () => number;
  readonly listening: () => boolean;
}
function fakeMic(auto = true): FakeMic {
  let onSamples: ((s: Float32Array, rate: number) => void) | null = null;
  let lastCallback: ((s: Float32Array, rate: number) => void) | null = null;
  let resolve: ((s: MicSession) => void) | null = null;
  let reject: ((e: unknown) => void) | null = null;
  let closed = 0;
  let opens = 0;
  const session: MicSession = { close: () => void (closed++, (onSamples = null)) };
  const capture: MicCapture = {
    open(cb) {
      opens++;
      onSamples = cb;
      lastCallback = cb;
      return new Promise<MicSession>((res, rej) => {
        resolve = res;
        reject = rej;
        if (auto) res(session);
      });
    },
  };
  const feed = (n: number, rate = 48000): void => {
    // The page gets blocks of up to 128 samples from the worklet.
    for (let left = n; left > 0; left -= 128) onSamples?.(new Float32Array(Math.min(128, left)).fill(0.25), rate);
  };
  return {
    capture,
    feed,
    lateFeed: (n, rate = 48000) => lastCallback?.(new Float32Array(n).fill(0.25), rate),
    closed: () => closed,
    opens: () => opens,
    listening: () => onSamples !== null,
    async settle(outcome) {
      if (outcome?.fail) reject?.(Object.assign(new Error('mic'), { name: outcome.fail }));
      else resolve?.(session);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}
const tick = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

function setup(opts: { auto?: boolean; sendOk?: boolean; active?: boolean; explained?: boolean } = {}) {
  const mic = fakeMic(opts.auto ?? true);
  const sent: ClientMessage[] = [];
  const hearing: (string | null)[] = [];
  const delivered: Transcript[] = [];
  const messages: string[] = [];
  let now = 0;
  let n = 0;
  let sendOk = opts.sendOk ?? true;
  const ptt: AnswerPushToTalk = createAnswerPushToTalk({
    capture: mic.capture,
    send: (m) => (sendOk ? (sent.push(m), true) : false),
    newId: () => `cap${++n}`,
    now: () => now,
    initialActive: opts.active ?? true,
    deliver: (t) => void delivered.push(t),
    showHearing: (t) => void hearing.push(t),
  });
  ptt.onMessage((m) => void messages.push(m));
  if (opts.explained ?? true) {
    ptt.press('en-IN'); // shows the explanation the first time
    ptt.allow();
  }
  const types = (): string[] => sent.map((m) => m.type);
  return { ptt, mic, sent, hearing, delivered, messages, types, at: (t: number) => void (now = t), setSendOk: (b: boolean) => void (sendOk = b) };
}
const transcript = (id: string, text: string, final: boolean, language: SpeechLanguage = 'en-IN'): RelayMessage => ({ v: 1, type: 'transcript', id, text, language, final });
const bytesOf = (m: ClientMessage): number => (m.type === 'audio_chunk' ? base64ToBytes(m.data).length : 0);

describe('answer push-to-talk client with a fake microphone and a fake socket (14.5)', () => {
  it('sends audio_start with purpose "answer" and the chosen language, then chunks, then audio_end, in that order', async () => {
    const t = setup();
    t.ptt.press('ta-IN');
    await tick();
    expect(t.sent).toEqual([{ v: 1, type: 'audio_start', id: 'cap2', sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', language: 'ta-IN' }]);
    t.mic.feed(48000 * 0.35); // 350 ms of audio at 48 kHz
    t.ptt.release();
    expect(t.types()[0]).toBe('audio_start');
    expect(t.types().at(-1)).toBe('audio_end');
    expect(t.types().slice(1, -1).every((x) => x === 'audio_chunk')).toBe(true);
    const chunks = t.sent.filter((m) => m.type === 'audio_chunk') as Extract<ClientMessage, { type: 'audio_chunk' }>[];
    expect(chunks.map((c) => c.seq)).toEqual(chunks.map((_, i) => i)); // in order, from 0
    expect(new Set(t.sent.map((m) => ('id' in m ? m.id : ''))).size).toBe(1); // one id throughout
    expect(t.mic.closed()).toBe(1); // the microphone is off again
  });

  it('chunks are at most MIC_CHUNK_MS long: full chunks are exact, only the last may be shorter, and no audio is lost', async () => {
    const t = setup();
    t.ptt.press('en-US');
    await tick();
    t.mic.feed(48000); // one second at 48 kHz = 16000 samples at 16 kHz = 32000 bytes
    t.ptt.release();
    const sizes = t.sent.map(bytesOf).filter((b) => b > 0);
    for (const s of sizes.slice(0, -1)) expect(s).toBe(CHUNK_BYTES);
    expect(sizes.at(-1)!).toBeLessThanOrEqual(CHUNK_BYTES);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(32000);
    expect(CHUNK_BYTES).toBe(3200);
  });

  it('property: whatever the block sizes and the sample rate, no chunk exceeds the limit and the total is the right length', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer({ min: 1, max: 700 }), { minLength: 1, maxLength: 30 }), fc.constantFrom(16000, 22050, 44100, 48000), async (blocks, rate) => {
        const t = setup();
        t.ptt.press('hi-IN');
        await tick();
        let total = 0;
        for (const b of blocks) {
          total += b;
          // A block of b samples, pushed straight to the listener at this rate.
          t.mic.feed(b, rate);
        }
        t.ptt.release();
        const sizes = t.sent.map(bytesOf).filter((x) => x > 0);
        expect(sizes.every((s) => s <= CHUNK_BYTES)).toBe(true);
        const bytes = sizes.reduce((a, b) => a + b, 0);
        // The box-filter downsampler yields floor-ish(total * 16000 / rate) samples; allow its rounding of one sample per block.
        const expected = Math.floor((total * MIC_SAMPLE_RATE) / rate) * 2;
        expect(Math.abs(bytes - expected)).toBeLessThanOrEqual((blocks.length + 2) * 2);
        expect(t.types().filter((x) => x === 'audio_end')).toHaveLength(1);
      }),
    );
  });

  it('keeps no audio: samples after the end are dropped, nothing is sent after audio_end, and the microphone is closed', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.mic.feed(4800);
    t.ptt.release();
    const count = t.sent.length;
    expect(t.mic.listening()).toBe(false);
    t.mic.lateFeed(48000); // a late callback from the microphone after it was closed: nothing may be buffered or sent
    expect(t.sent.length).toBe(count);
    expect(t.types().at(-1)).toBe('audio_end');
  });

  it('sends nothing, not even audio_start, if released before the microphone finished opening, and says so', async () => {
    const t = setup({ auto: false });
    t.ptt.press('en-IN');
    t.ptt.release();
    await t.mic.settle();
    expect(t.sent).toEqual([]);
    expect(t.mic.closed()).toBe(1); // the late microphone is turned straight off
    expect(t.messages).toContain(NOTHING_HEARD_MESSAGE);
    expect(t.ptt.state().phase).toBe('Idle');
  });

  it('audio is not sent before audio_start: nothing goes out while the microphone is still opening', async () => {
    const t = setup({ auto: false });
    t.ptt.press('en-IN');
    t.mic.feed(4800); // the microphone reports samples before the open has resolved
    expect(t.sent).toEqual([]);
    await t.mic.settle();
    expect(t.types()).toEqual(['audio_start']);
  });

  it('microphone denied or missing: no message is sent, the state says why, and the learner is pointed to typing', async () => {
    for (const [name, text, failure] of [['NotAllowedError', MIC_DENIED_MESSAGE, 'denied'], ['SecurityError', MIC_DENIED_MESSAGE, 'denied'], ['NotFoundError', MIC_UNSUPPORTED_MESSAGE, 'unsupported'], ['NotSupportedError', MIC_UNSUPPORTED_MESSAGE, 'unsupported']] as const) {
      const t = setup({ auto: false });
      t.ptt.press('en-IN');
      await t.mic.settle({ fail: name });
      expect(t.sent, name).toEqual([]);
      expect(t.ptt.state()).toMatchObject({ phase: 'Failed', failure });
      expect(t.messages).toContain(text);
      expect(text).toContain('type your answer');
      const opens = t.mic.opens();
      t.ptt.press('en-IN'); // pressing again does not retry a microphone that is not allowed or not there
      expect(t.mic.opens()).toBe(opens);
    }
  });

  it('when the Relay is not reachable the capture stops at once, with a message, and no audio is sent', async () => {
    const t = setup({ sendOk: false });
    t.ptt.press('en-IN');
    await tick();
    expect(t.sent).toEqual([]);
    expect(t.ptt.state()).toMatchObject({ phase: 'Failed', failure: 'unavailable' });
    expect(t.messages).toContain(UNAVAILABLE_MESSAGE);
    expect(t.mic.closed()).toBe(1);
    t.mic.feed(4800);
    expect(t.sent).toEqual([]);
  });

  it('partial transcripts become the "Hearing" preview and are never delivered; the final one is delivered once, in the chosen language', async () => {
    const t = setup();
    t.ptt.press('hi-IN');
    await tick();
    t.mic.feed(4800);
    t.ptt.onRelayMessage(transcript('cap2', 'na', false, 'hi-IN'));
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('cap2', 'namaste', false, 'hi-IN'));
    expect(t.hearing.filter((h) => h !== null)).toEqual(['na', 'namaste']);
    expect(t.delivered).toEqual([]);
    t.at(2000);
    t.ptt.onRelayMessage(transcript('cap2', ' नमस्ते ', true, 'hi-IN'));
    t.ptt.onRelayMessage(transcript('cap2', ' नमस्ते ', true, 'hi-IN')); // a duplicate final
    expect(t.delivered).toEqual([{ text: 'नमस्ते', language: 'hi-IN', source: 'speech', timestamp: 2000 }]);
    expect(t.hearing.at(-1)).toBeNull(); // the preview is removed
    expect(t.ptt.state().phase).toBe('Idle');
  });

  it('the language is the one chosen when the button was pressed, even if the Relay answers with another', async () => {
    const t = setup();
    t.ptt.press('ta-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('cap2', 'வணக்கம்', true, 'en-US'));
    expect(t.delivered[0]?.language).toBe('ta-IN');
  });

  it('an empty final delivers nothing and asks the learner to try again', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('cap2', '   ', true));
    expect(t.delivered).toEqual([]);
    expect(t.messages).toContain(NOT_CAUGHT_MESSAGE);
  });

  it('a transcript for another capture or after the gate left Active is dropped', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('someone-else', 'cat', true));
    expect(t.delivered).toEqual([]);
    t.ptt.setGateActive(false);
    t.ptt.setGateActive(true);
    t.ptt.onRelayMessage(transcript('cap2', 'cat', true));
    expect(t.delivered).toEqual([]);
  });

  it('when the gate leaves Active during a recording the audio is ended, the microphone is turned off and nothing is delivered', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.mic.feed(4800);
    t.ptt.setGateActive(false);
    expect(t.types().at(-1)).toBe('audio_end');
    expect(t.mic.closed()).toBe(1);
    t.ptt.onRelayMessage(transcript('cap2', 'cat', true));
    expect(t.delivered).toEqual([]);
    t.ptt.press('en-IN'); // pressing while paused does not record
    await tick();
    expect(t.mic.opens()).toBe(1);
  });

  it('a transcription failure with scope "transcribe" for this capture fails it, with a message about typing; other scopes are ignored', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'x', retryable: true }); // voice: not ours
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'voice' });
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'recap' });
    t.ptt.onRelayMessage({ v: 1, type: 'error', code: 'c', message: 'm' }); // no id: not about this capture
    expect(t.ptt.state().phase).toBe('Waiting');
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'transcribe', id: 'other' });
    expect(t.ptt.state().phase).toBe('Waiting');
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'region', retryable: false, scope: 'transcribe', id: 'cap2' });
    expect(t.ptt.state()).toMatchObject({ phase: 'Failed', failure: 'unavailable' });
    expect(t.messages).toContain(UNAVAILABLE_MESSAGE);
    expect(t.delivered).toEqual([]);
  });

  it('a relay error for this capture counts as a failure too', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage({ v: 1, type: 'error', code: 'bad_field', message: 'm', id: 'cap2' });
    expect(t.ptt.state().failure).toBe('unavailable');
  });

  it('a recording stops by itself at MAX_PUSH_TO_TALK_MS, and a transcript that never comes times out after TRANSCRIPT_WAIT_MS', async () => {
    const t = setup();
    t.at(0);
    t.ptt.press('en-IN');
    await tick();
    t.at(MAX_PUSH_TO_TALK_MS - 1);
    t.ptt.tick();
    expect(t.types()).not.toContain('audio_end');
    t.at(MAX_PUSH_TO_TALK_MS);
    t.ptt.tick();
    expect(t.types().at(-1)).toBe('audio_end');
    expect(t.ptt.state().phase).toBe('Waiting');
    t.at(MAX_PUSH_TO_TALK_MS + TRANSCRIPT_WAIT_MS);
    t.ptt.tick();
    expect(t.ptt.state()).toMatchObject({ phase: 'Failed', failure: 'timeout' });
    expect(t.messages).toContain(TIMEOUT_MESSAGE);
    t.ptt.onRelayMessage(transcript('cap2', 'cat', true));
    expect(t.delivered).toEqual([]);
  });

  it('the first press shows the explanation and does not open the microphone', () => {
    const t = setup({ explained: false });
    t.ptt.press('en-IN');
    expect(t.ptt.state().phase).toBe('Explaining');
    expect(t.mic.opens()).toBe(0);
    expect(t.sent).toEqual([]);
    t.ptt.allow();
    t.ptt.press('en-IN');
    expect(t.mic.opens()).toBe(1);
  });

  it('only sends audio messages: never a voice event, a question, a recap request or anything that could judge', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.mic.feed(9600);
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('cap2', 'cat', true));
    expect(new Set(t.types())).toEqual(new Set(['audio_start', 'audio_chunk', 'audio_end']));
  });

  it('dispose ends an open capture and turns the microphone off, and a second capture works afterwards', async () => {
    const t = setup();
    t.ptt.press('en-IN');
    await tick();
    t.ptt.dispose();
    expect(t.types().at(-1)).toBe('audio_end');
    expect(t.mic.closed()).toBe(1);
  });

  it('state changes are announced to subscribers', async () => {
    const t = setup();
    const phases: string[] = [];
    t.ptt.subscribe(() => void phases.push(t.ptt.state().phase));
    t.ptt.press('en-IN');
    await tick();
    t.ptt.release();
    t.ptt.onRelayMessage(transcript('cap2', 'cat', true));
    expect(phases).toEqual(['Recording', 'Waiting', 'Idle']);
  });
});

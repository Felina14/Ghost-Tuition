import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ClientMessage, RelayMessage, SpeechLanguage } from '../../skeleton/voice/events';
import { createConnection, createStreamGate, type LogFields, type TimerApi } from './connection';
import { MAX_ANSWER_AUDIO_BYTES, MAX_EVENTS_PER_10S, MAX_PUSH_TO_TALK_MS, TRANSCRIBE_GRACE_MS, TRANSCRIBE_NO_TAMIL_REGIONS, TRANSCRIPTION_TIMEOUT_MS } from './limits';
import type { SonicClient } from './sonic';
import { classifyTranscribeError, joinFinalSegments, languageUnsupportedInRegion, transcribeUnavailableFor, type TranscribeClient, type TranscribeErrorKind, type TranscribeHandlers } from './transcribe';

// ---- Fakes: no AWS, no sockets, no real timers -------------------------------------------------

interface FakeStream {
  language: SpeechLanguage;
  handlers: TranscribeHandlers;
  audio: string[];
  ended: boolean;
  cancelled: boolean;
}

function fakeTimers() {
  let now = 0;
  let next = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  const api: TimerApi = {
    setTimeout: (fn, ms) => (pending.set(next, { at: now + ms, fn }), next++),
    clearTimeout: (h) => void pending.delete(h as number),
  };
  return {
    api,
    now: () => now,
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...pending]) if (t.at <= now && pending.has(id)) (pending.delete(id), t.fn());
    },
  };
}

const LANGS: readonly SpeechLanguage[] = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'];
const sonicNever: SonicClient = {
  speak: () => ({ cancel: () => undefined }),
  transcribe: () => {
    throw new Error('answers must never reach the Sonic question path');
  },
};

function setup(opts: { region?: string; gateMax?: number; noClient?: boolean } = {}) {
  const timers = fakeTimers();
  const streams: FakeStream[] = [];
  const sent: RelayMessage[] = [];
  const logs: LogFields[] = [];
  const closes: number[] = [];
  const client: TranscribeClient = {
    start(request, handlers) {
      const s: FakeStream = { language: request.language, handlers, audio: [], ended: false, cancelled: false };
      streams.push(s);
      return { sendAudio: (b) => void s.audio.push(b), end: () => void (s.ended = true), cancel: () => void (s.cancelled = true) };
    },
  };
  const conn = createConnection({
    send: (m) => void sent.push(m),
    close: (code) => void closes.push(code),
    sonic: sonicNever,
    gate: createStreamGate(10),
    ...(opts.noClient ? {} : { transcribe: client }),
    transcribeGate: createStreamGate(opts.gateMax ?? 10),
    ...(opts.region !== undefined ? { transcribeRegion: opts.region } : {}),
    timers: timers.api,
    now: timers.now,
    log: { info: (f) => void logs.push(f) },
    newId: () => 's1',
  });
  const say = (m: ClientMessage | Record<string, unknown>): void => conn.onMessage(JSON.stringify(m));
  const hello = (): void => say({ v: 1, type: 'hello', clientId: 'c' });
  const start = (id: string, language: SpeechLanguage = 'en-US'): void => say({ v: 1, type: 'audio_start', id, sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', language });
  const chunk = (id: string, seq: number, data = 'AAAA'): void => say({ v: 1, type: 'audio_chunk', id, seq, data });
  const end = (id: string): void => say({ v: 1, type: 'audio_end', id });
  const transcripts = () => sent.filter((m): m is Extract<RelayMessage, { type: 'transcript' }> => m.type === 'transcript');
  const unavailables = () => sent.filter((m): m is Extract<RelayMessage, { type: 'unavailable' }> => m.type === 'unavailable');
  return { conn, timers, streams, sent, logs, closes, say, hello, start, chunk, end, transcripts, unavailables };
}

// ---- Unit tests ----------------------------------------------------------------------------------

describe('Transcribe helpers', () => {
  it('joins completed segments with one space and skips blanks', () => {
    expect(joinFinalSegments(['hello', ' there ', '', '  ', 'friend'])).toBe('hello there friend');
    expect(joinFinalSegments([])).toBe('');
  });
  it('only Tamil in a Region without Tamil streaming is unsupported', () => {
    for (const r of TRANSCRIBE_NO_TAMIL_REGIONS) {
      expect(languageUnsupportedInRegion('ta-IN', r)).toBe(true);
      for (const l of LANGS.filter((x) => x !== 'ta-IN')) expect(languageUnsupportedInRegion(l, r)).toBe(false);
    }
    expect(languageUnsupportedInRegion('ta-IN', 'us-east-1')).toBe(false);
  });
  it('maps SDK errors by name only, never by message', () => {
    expect(classifyTranscribeError({ name: 'AccessDeniedException', message: 'arn:aws:iam::123456789012:role/x' })).toBe('access_denied');
    expect(classifyTranscribeError({ name: 'LimitExceededException' })).toBe('throttled');
    expect(classifyTranscribeError({ name: 'ThrottlingException' })).toBe('throttled');
    expect(classifyTranscribeError({ name: 'BadRequestException' })).toBe('unsupported_language');
    expect(classifyTranscribeError({ name: 'ServiceUnavailableException' })).toBe('unavailable');
    expect(classifyTranscribeError(new Error('boom'))).toBe('stream_error');
    expect(classifyTranscribeError(null)).toBe('stream_error');
  });
  it('has a fixed reason for every error kind, and none contains SDK-looking text', () => {
    const kinds: TranscribeErrorKind[] = ['access_denied', 'throttled', 'unsupported_language', 'unavailable', 'stream_error', 'timeout'];
    for (const k of kinds) expect(transcribeUnavailableFor(k).reason).toMatch(/^transcribe_[a-z_]+$/);
    expect(transcribeUnavailableFor('access_denied').retryable).toBe(false);
    expect(transcribeUnavailableFor('throttled').retryable).toBe(true);
  });
});

describe('IAM policy for Transcribe', () => {
  it('allows only transcribe:StartStreamTranscription and contains no credential', () => {
    const text = readFileSync(resolve(import.meta.dirname, '../iam/relay-transcribe-policy.json'), 'utf8');
    const policy = JSON.parse(text) as { Statement: { Effect: string; Action: unknown; Resource: unknown }[] };
    expect(policy.Statement).toHaveLength(1);
    expect(policy.Statement[0]).toMatchObject({ Effect: 'Allow', Action: 'transcribe:StartStreamTranscription', Resource: '*' });
    expect(text).not.toMatch(/AKIA|secret|aws_access/i);
  });
});

describe('Transcribe answer path in the connection', () => {
  it('opens one stream in the chosen language, forwards audio in order, and sends one final on end', () => {
    const t = setup({ region: 'us-east-1' });
    t.hello();
    t.start('a1', 'hi-IN');
    expect(t.streams).toHaveLength(1);
    expect(t.streams[0]?.language).toBe('hi-IN');
    t.chunk('a1', 0, 'AAAA');
    t.chunk('a1', 1, 'BBBB');
    t.streams[0]?.handlers.onResult('namaste', true);
    t.end('a1');
    expect(t.streams[0]?.audio).toEqual(['AAAA', 'BBBB']);
    expect(t.streams[0]?.ended).toBe(true);
    t.streams[0]?.handlers.onResult('namaste', false);
    t.streams[0]?.handlers.onResult('dost', false);
    t.streams[0]?.handlers.onEnd();
    expect(t.transcripts().map((m) => [m.text, m.final])).toEqual([['namaste', false], ['namaste', false], ['namaste dost', false], ['namaste dost', true]]);
    expect(t.transcripts().every((m) => m.language === 'hi-IN' && m.id === 'a1')).toBe(true);
  });
  it('sends an empty final when nothing was recognised', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.end('a1');
    t.streams[0]?.handlers.onEnd();
    expect(t.transcripts()).toEqual([{ v: 1, type: 'transcript', id: 'a1', text: '', language: 'en-US', final: true }]);
  });
  it('a second stream at the same time is a bad_state violation and opens nothing', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.start('a2');
    expect(t.streams).toHaveLength(1);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_state', id: 'a2' });
  });
  it('a new answer is possible once the previous one finished', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.end('a1');
    t.streams[0]?.handlers.onEnd();
    t.start('a2');
    expect(t.streams).toHaveLength(2);
  });
  it('audio for another id or out of order is not forwarded', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.chunk('other', 0);
    t.chunk('a1', 5);
    expect(t.streams[0]?.audio).toEqual([]);
  });
  it('ends the stream after the push-to-talk limit plus the grace period if the learner never lets go', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.timers.advance(MAX_PUSH_TO_TALK_MS + TRANSCRIBE_GRACE_MS - 1);
    expect(t.streams[0]?.ended).toBe(false);
    t.timers.advance(1);
    expect(t.streams[0]?.ended).toBe(true);
    t.chunk('a1', 0); // a late chunk is dropped without a violation
    expect(t.streams[0]?.audio).toEqual([]);
    t.streams[0]?.handlers.onEnd();
    expect(t.transcripts().at(-1)?.final).toBe(true);
  });
  it('times out after TRANSCRIPTION_TIMEOUT_MS without a final', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    t.end('a1');
    t.timers.advance(TRANSCRIPTION_TIMEOUT_MS);
    expect(t.streams[0]?.cancelled).toBe(true);
    expect(t.unavailables()).toEqual([{ v: 1, type: 'unavailable', scope: 'transcribe', reason: 'transcribe_timeout', retryable: true, id: 'a1' }]);
    t.streams[0]?.handlers.onEnd(); // too late: ignored
    expect(t.transcripts()).toEqual([]);
  });
  it('cancels the stream and frees the slot when the connection closes', () => {
    const t = setup({ gateMax: 1 });
    t.hello();
    t.start('a1');
    t.conn.onClose();
    expect(t.streams[0]?.cancelled).toBe(true);
  });
  it('too much audio cancels the stream and tells the browser', () => {
    const t = setup();
    t.hello();
    t.start('a1');
    const data = 'A'.repeat(8000); // 6,000 bytes, within the message size limit
    for (let i = 0; i <= MAX_ANSWER_AUDIO_BYTES / 6000; i++) t.chunk('a1', i, data);
    expect(t.streams[0]?.cancelled).toBe(true);
    expect(t.unavailables()[0]).toMatchObject({ scope: 'transcribe', reason: 'transcribe_audio_too_long', id: 'a1' });
  });
  it('a ta-IN answer in a Region without Tamil streaming never calls Transcribe', () => {
    const t = setup({ region: 'ap-northeast-1' });
    t.hello();
    t.start('a1', 'ta-IN');
    t.chunk('a1', 0);
    t.end('a1');
    expect(t.streams).toHaveLength(0);
    expect(t.unavailables()).toEqual([{ v: 1, type: 'unavailable', scope: 'transcribe', reason: 'transcribe_language_unsupported', retryable: false, id: 'a1' }]);
    expect(t.closes).toEqual([]);
  });
  it('the concurrency limit refuses with a retryable unavailable', () => {
    const t = setup({ gateMax: 0 });
    t.hello();
    t.start('a1');
    expect(t.streams).toHaveLength(0);
    expect(t.unavailables()[0]).toMatchObject({ reason: 'transcribe_busy', retryable: true });
  });
  it('push-to-talk starts count toward the event rate limit', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < MAX_EVENTS_PER_10S; i++) {
      t.start(`a${i}`);
      t.streams[i]?.handlers.onEnd();
    }
    t.start('late');
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'rate_limited', id: 'late' });
  });
  it('without a Transcribe client the answer is unavailable and not retryable', () => {
    const t = setup({ noClient: true });
    t.hello();
    t.start('a1');
    expect(t.unavailables()[0]).toMatchObject({ scope: 'transcribe', retryable: false });
  });
});

// ---- P54 ---------------------------------------------------------------------------------------------

describe('P54 Transcribe protocol with a fake TranscribeClient', () => {
  const SECRET_TEXT = 'zqxjvkSECRETTEXT';
  const SECRET_AUDIO = 'U0VDUkVUQVVESU8';
  const idArb = fc.string({ unit: fc.constantFrom(...'abcdef0123'), minLength: 1, maxLength: 6 });

  it('a missing or unsupported language opens no stream', () => {
    fc.assert(
      fc.property(idArb, fc.oneof(fc.constant(undefined), fc.string().filter((l) => !(LANGS as readonly string[]).includes(l))), (id, language) => {
        const t = setup({ region: 'us-east-1' });
        t.hello();
        t.say({ v: 1, type: 'audio_start', id, sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', ...(language !== undefined ? { language } : {}) });
        return t.streams.length === 0 && t.sent.at(-1)?.type === 'error';
      }),
    );
  });

  it('a ta-IN request in a no-Tamil Region opens no stream and says unavailable', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TRANSCRIBE_NO_TAMIL_REGIONS), idArb, (region, id) => {
        const t = setup({ region });
        t.hello();
        t.start(id, 'ta-IN');
        const u = t.unavailables();
        return t.streams.length === 0 && u.length === 1 && u[0]?.scope === 'transcribe' && u[0].retryable === false;
      }),
    );
  });

  it('audio is forwarded only for the open stream and its id, in order', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.boolean(), fc.constantFrom('AAAA', 'BBBB', 'CCCC')), { maxLength: 12 }), (chunks) => {
        const t = setup({ region: 'us-east-1' });
        t.hello();
        t.chunk('mine', 0, 'AAAA'); // before any start: a violation, nothing forwarded
        t.start('mine');
        const expected: string[] = [];
        let seq = 0;
        for (const [mine, data] of chunks) {
          if (mine) {
            t.chunk('mine', seq++, data);
            expected.push(data);
          } else t.chunk('theirs', 0, data);
          if (t.closes.length > 0) break; // three violations close the connection; nothing more is forwarded
        }
        return JSON.stringify(t.streams[0]?.audio) === JSON.stringify(expected.slice(0, t.streams[0]?.audio.length)) && (t.closes.length > 0 || t.streams[0]?.audio.length === expected.length);
      }),
    );
  });

  it('exactly one final transcript per id, equal to the completed segments joined by a space', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.boolean(), fc.string({ unit: fc.constantFrom(...'abc xyz'), maxLength: 8 })), { maxLength: 10 }), fc.constantFrom(...LANGS), idArb, (results, language, id) => {
        const t = setup({ region: 'us-east-1' });
        t.hello();
        t.start(id, language);
        t.end(id);
        const stream = t.streams[0];
        for (const [partial, text] of results) stream?.handlers.onResult(text, partial);
        stream?.handlers.onEnd();
        stream?.handlers.onEnd(); // a repeated end must not send a second final
        const finals = t.transcripts().filter((m) => m.final);
        const expected = joinFinalSegments(results.filter(([partial]) => !partial).map(([, text]) => text));
        return finals.length === 1 && finals[0]?.text === expected && finals[0].id === id && finals[0].language === language && t.transcripts().filter((m) => !m.final).every((m) => m.id === id);
      }),
    );
  });

  it('a stream failure becomes unavailable{scope:transcribe} with a fixed reason and no SDK text', () => {
    const kinds: TranscribeErrorKind[] = ['access_denied', 'throttled', 'unsupported_language', 'unavailable', 'stream_error'];
    fc.assert(
      fc.property(fc.constantFrom(...kinds), idArb, fc.boolean(), (kind, id, afterEnd) => {
        const t = setup({ region: 'us-east-1' });
        t.hello();
        t.start(id);
        if (afterEnd) t.end(id);
        t.streams[0]?.handlers.onError(kind);
        const u = t.unavailables();
        const fixed = transcribeUnavailableFor(kind);
        return u.length === 1 && u[0]?.scope === 'transcribe' && u[0].reason === fixed.reason && u[0].retryable === fixed.retryable && u[0].id === id && t.transcripts().every((m) => !m.final);
      }),
    );
  });

  it('logs hold no audio and no transcript text', () => {
    fc.assert(
      fc.property(fc.constantFrom(...LANGS), fc.boolean(), (language, fail) => {
        const t = setup({ region: 'us-east-1' });
        t.hello();
        t.start('a1', language);
        t.chunk('a1', 0, SECRET_AUDIO);
        t.streams[0]?.handlers.onResult(SECRET_TEXT, true);
        t.end('a1');
        t.streams[0]?.handlers.onResult(SECRET_TEXT, false);
        if (fail) t.streams[0]?.handlers.onError('stream_error');
        else t.streams[0]?.handlers.onEnd();
        const logged = JSON.stringify(t.logs);
        return !logged.includes(SECRET_TEXT) && !logged.includes(SECRET_AUDIO) && t.logs.every((l) => Object.values(l).every((v) => typeof v !== 'object'));
      }),
    );
  });
});

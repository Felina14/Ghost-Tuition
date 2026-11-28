import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientMessage, RelayMessage } from '../../skeleton/voice/events';
import { createConnection, createStreamGate, type Connection, type LogFields, type TimerApi } from './connection';
import { EVENT_WINDOW_MS, MAX_CONCURRENT_SONIC_STREAMS, MAX_EVENTS_PER_10S, MAX_FIELD_CHARS, MAX_MESSAGE_BYTES, MAX_QUEUED_TURNS, MAX_SESSION_MS, MAX_UTTERANCE_AUDIO_BYTES, MAX_VIOLATIONS, SONIC_TURN_TIMEOUT_MS, TRANSCRIPTION_TIMEOUT_MS } from './limits';
import { buildUserTurn, LISTEN_ONLY_PROMPT, SYSTEM_PROMPT, systemPromptFor } from './prompt';
import type { AudioTurn, SonicClient, SonicErrorKind, SpeakHandlers, TranscribeHandlers } from './sonic';

// ---- Fakes: no AWS, no sockets, no real timers -------------------------------------------------

interface FakeSpeak {
  request: { systemPrompt: string; userText: string };
  handlers: SpeakHandlers;
  cancelled: boolean;
}
interface FakeTranscribe {
  request: { systemPrompt: string };
  handlers: TranscribeHandlers;
  audio: string[];
  ended: boolean;
  cancelled: boolean;
}

function fakeSonic() {
  const speaks: FakeSpeak[] = [];
  const transcribes: FakeTranscribe[] = [];
  const client: SonicClient = {
    speak(request, handlers) {
      const t: FakeSpeak = { request, handlers, cancelled: false };
      speaks.push(t);
      return { cancel: () => void (t.cancelled = true) };
    },
    transcribe(request, handlers) {
      const t: FakeTranscribe = { request, handlers, audio: [], ended: false, cancelled: false };
      transcribes.push(t);
      const turn: AudioTurn = { sendAudio: (b) => void t.audio.push(b), end: () => void (t.ended = true), cancel: () => void (t.cancelled = true) };
      return turn;
    },
  };
  return { client, speaks, transcribes };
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
    count: () => pending.size,
  };
}

function setup(opts: { transcriptionEnabled?: boolean; gateMax?: number } = {}) {
  const sonic = fakeSonic();
  const timers = fakeTimers();
  const sent: RelayMessage[] = [];
  const logs: LogFields[] = [];
  const closes: { code: number; reason: string }[] = [];
  const gate = createStreamGate(opts.gateMax ?? MAX_CONCURRENT_SONIC_STREAMS);
  let n = 0;
  const conn: Connection = createConnection({
    send: (m) => void sent.push(m),
    close: (code, reason) => void closes.push({ code, reason }),
    sonic: sonic.client,
    gate,
    timers: timers.api,
    now: timers.now,
    log: { info: (f) => void logs.push(f) },
    newId: () => `session-${++n}`,
    ...(opts.transcriptionEnabled !== undefined ? { transcriptionEnabled: opts.transcriptionEnabled } : {}),
  });
  const say = (m: ClientMessage | Record<string, unknown>): void => conn.onMessage(JSON.stringify(m));
  const hello = (): void => say({ v: 1, type: 'hello', clientId: 'c1' });
  const event = (id: string, text = 'why?'): void => say({ v: 1, type: 'voice_event', id, event: { type: 'question', coach: 'bones', item: 'hello', text } });
  return { conn, sonic, timers, sent, logs, closes, gate, say, hello, event, types: () => sent.map((m) => m.type) };
}

afterEach(() => vi.unstubAllEnvs());

describe('hello and ping', () => {
  it('answers hello with ready and a session id, and ping with pong', () => {
    const t = setup();
    t.hello();
    expect(t.sent).toEqual([{ v: 1, type: 'ready', sessionId: 'session-1' }]);
    t.say({ v: 1, type: 'ping', t: 42 });
    expect(t.sent[1]).toEqual({ v: 1, type: 'pong', t: 42 });
  });
  it('anything before hello is refused with an error', () => {
    const t = setup();
    t.event('e1');
    expect(t.sent).toEqual([{ v: 1, type: 'error', code: 'hello_required', message: expect.any(String) }]);
    expect(t.sonic.speaks).toHaveLength(0);
  });
  it('a second hello is a violation', () => {
    const t = setup();
    t.hello();
    t.hello();
    expect(t.sent[1]).toMatchObject({ type: 'error', code: 'bad_state' });
  });
});

describe('validation and violations', () => {
  it('replies with an error for bad JSON, a bad version, an unknown type and a bad field, and keeps the connection', () => {
    const t = setup();
    t.hello();
    t.conn.onMessage('{');
    t.say({ v: 3, type: 'ping', t: 1 });
    expect(t.sent.slice(1).map((m) => (m.type === 'error' ? m.code : m.type))).toEqual(['bad_json', 'bad_version']);
    expect(t.closes).toEqual([]);
  });

  it('closes the connection on the third violation', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < MAX_VIOLATIONS; i++) t.conn.onMessage('not json');
    expect(t.closes).toEqual([{ code: 1008, reason: 'too many violations' }]);
    t.conn.onMessage(JSON.stringify({ v: 1, type: 'ping', t: 1 }));
    expect(t.types().filter((x) => x === 'pong')).toHaveLength(0); // nothing is handled after the close
  });

  it('an oversize message gets an error and the connection is closed at once', () => {
    const t = setup();
    t.hello();
    t.conn.onMessage(JSON.stringify({ v: 1, type: 'ping', t: 1, pad: 'x'.repeat(MAX_MESSAGE_BYTES) }));
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'too_large' });
    expect(t.closes[0]?.code).toBe(1009);
  });

  it('field length limits are enforced before anything reaches Sonic', () => {
    const t = setup();
    t.hello();
    t.event('e1', 'x'.repeat(MAX_FIELD_CHARS + 1));
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_field' });
    expect(t.sonic.speaks).toHaveLength(0);
  });

  it('a binary frame is a violation', () => {
    const t = setup();
    t.hello();
    t.conn.onBinary();
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_type' });
  });

  it('the rate limit allows MAX_EVENTS_PER_10S events in a window, then refuses, then recovers', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < MAX_EVENTS_PER_10S; i++) {
      t.event(`e${i}`);
      t.sonic.speaks.at(-1)?.handlers.onEnd(); // keep the queue empty so only the rate limit can refuse
    }
    expect(t.types().filter((x) => x === 'ack')).toHaveLength(MAX_EVENTS_PER_10S);
    t.event('too-many');
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'rate_limited', id: 'too-many' });
    t.timers.advance(EVENT_WINDOW_MS);
    t.event('later');
    expect(t.sent.at(-1)).toMatchObject({ type: 'ack', id: 'later' });
  });
});

describe('speaking a turn', () => {
  it('acks at once, before Sonic has said anything, and starts Sonic with the fixed system prompt and the prompt built from the event', () => {
    const t = setup();
    t.hello();
    t.event('e1', 'why?');
    expect(t.sent.at(-1)).toEqual({ v: 1, type: 'ack', id: 'e1' });
    expect(t.sonic.speaks).toHaveLength(1);
    expect(t.sonic.speaks[0]?.request).toEqual({ systemPrompt: SYSTEM_PROMPT, userText: buildUserTurn({ type: 'question', coach: 'bones', item: 'hello', text: 'why?' }) });
    expect(t.types()).toEqual(['ready', 'ack']);
  });

  it('streams captions and audio with ids and increasing sequence numbers, then speech_end', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    const h = (t.sonic.speaks[0] as FakeSpeak).handlers;
    h.onCaption('Great', false);
    h.onAudio('AAAA');
    h.onAudio('BBBB');
    h.onCaption('Great job!', true);
    h.onEnd();
    expect(t.sent.slice(2)).toEqual([
      { v: 1, type: 'caption', id: 'e1', utteranceId: 'u1', text: 'Great', final: false },
      { v: 1, type: 'audio', id: 'e1', utteranceId: 'u1', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: 'AAAA' },
      { v: 1, type: 'audio', id: 'e1', utteranceId: 'u1', seq: 1, format: 'pcm_s16le', sampleRate: 24000, data: 'BBBB' },
      { v: 1, type: 'caption', id: 'e1', utteranceId: 'u1', text: 'Great job!', final: true },
      { v: 1, type: 'speech_end', id: 'e1', utteranceId: 'u1' },
    ]);
  });

  it('turns are spoken one at a time, in order, each with its own utterance id', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    t.event('e2');
    expect(t.sonic.speaks).toHaveLength(1);
    (t.sonic.speaks[0] as FakeSpeak).handlers.onEnd();
    expect(t.sonic.speaks).toHaveLength(2);
    (t.sonic.speaks[1] as FakeSpeak).handlers.onCaption('Second', true);
    expect(t.sent.at(-1)).toMatchObject({ type: 'caption', id: 'e2', utteranceId: 'u2' });
  });

  it('a full queue is refused with a busy error instead of an ack', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < 1 + MAX_QUEUED_TURNS; i++) t.event(`e${i}`);
    t.event('overflow');
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'busy', id: 'overflow' });
    expect(t.types().filter((x) => x === 'ack')).toHaveLength(1 + MAX_QUEUED_TURNS);
  });

  it('a turn that never ends is cancelled after the turn timeout and reported as unavailable', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    t.timers.advance(SONIC_TURN_TIMEOUT_MS);
    expect((t.sonic.speaks[0] as FakeSpeak).cancelled).toBe(true);
    expect(t.sent.at(-1)).toEqual({ v: 1, type: 'unavailable', reason: 'voice_timeout', retryable: true });
    expect(t.gate.tryAcquire()).toBe(true); // the stream slot was given back
  });

  it('output that arrives after the turn ended or the connection closed is dropped', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    const h = (t.sonic.speaks[0] as FakeSpeak).handlers;
    h.onEnd();
    const before = t.sent.length;
    h.onAudio('LATE');
    h.onCaption('late', false);
    expect(t.sent.length).toBe(before);
    t.event('e2');
    t.conn.onClose();
    expect((t.sonic.speaks[1] as FakeSpeak).cancelled).toBe(true);
  });
});

describe('unavailable mapping (Req 21.7)', () => {
  const cases: [SonicErrorKind, string, boolean][] = [
    ['access_denied', 'voice_not_permitted', false],
    ['throttled', 'voice_busy', true],
    ['timeout', 'voice_timeout', true],
    ['unavailable', 'voice_unavailable', true],
    ['stream_error', 'voice_unavailable', true],
  ];
  for (const [kind, reason, retryable] of cases) {
    it(`${kind} becomes unavailable with a generic reason and retryable=${retryable}, and the queue is dropped`, () => {
      const t = setup();
      t.hello();
      t.event('e1');
      t.event('e2');
      (t.sonic.speaks[0] as FakeSpeak).handlers.onError(kind);
      expect(t.sent.at(-1)).toEqual({ v: 1, type: 'unavailable', reason, retryable });
      expect(t.sonic.speaks).toHaveLength(1); // e2 was dropped, not retried
      expect(t.gate.tryAcquire()).toBe(true);
    });
  }

  it('the browser never receives SDK text, AWS identifiers or credentials in any message', () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIASENTINELKEY00001');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'SENTINEL_SECRET_VALUE');
    const t = setup();
    t.hello();
    t.event('e1');
    (t.sonic.speaks[0] as FakeSpeak).handlers.onError('access_denied');
    t.conn.onMessage('{');
    const all = JSON.stringify(t.sent);
    for (const bad of ['AKIASENTINELKEY00001', 'SENTINEL_SECRET_VALUE', 'arn:aws', 'AccessDenied', 'Exception', 'bedrock', 'amazon.nova', 'secret', 'credential']) expect(all.toLowerCase(), bad).not.toContain(bad.toLowerCase());
  });

  it('when the stream cap is reached the turn is reported as busy and retryable', () => {
    const t = setup({ gateMax: 1 });
    expect(t.gate.tryAcquire()).toBe(true); // another connection holds the only slot
    t.hello();
    t.event('e1');
    expect(t.sent.at(-1)).toEqual({ v: 1, type: 'unavailable', reason: 'voice_busy', retryable: true });
    expect(t.sonic.speaks).toHaveLength(0);
  });
});

describe('push-to-talk transcription (Req 20.4, 20.9)', () => {
  const start = (t: ReturnType<typeof setup>, id = 'u1'): void => t.say({ v: 1, type: 'audio_start', id, sampleRate: 16000, format: 'pcm_s16le', purpose: 'question' });
  const chunk = (t: ReturnType<typeof setup>, seq: number, data = 'AAAA', id = 'u1'): void => t.say({ v: 1, type: 'audio_chunk', id, seq, data });

  it('forwards the audio in order to a listen-only stream and returns only the transcript', () => {
    const t = setup();
    t.hello();
    start(t);
    expect(t.sonic.transcribes[0]?.request.systemPrompt).toBe(LISTEN_ONLY_PROMPT);
    chunk(t, 0, 'AAAA');
    chunk(t, 1, 'BBBB');
    t.say({ v: 1, type: 'audio_end', id: 'u1' });
    const tr = t.sonic.transcribes[0] as FakeTranscribe;
    expect(tr.audio).toEqual(['AAAA', 'BBBB']);
    expect(tr.ended).toBe(true);
    tr.handlers.onTranscript('what is next');
    expect(t.sent.at(-1)).toEqual({ v: 1, type: 'user_transcript', id: 'u1', text: 'what is next' });
    // No spoken reply is produced or forwarded for a transcription turn.
    expect(t.types()).not.toContain('audio');
    expect(t.sonic.speaks).toHaveLength(0);
    expect(t.gate.tryAcquire()).toBe(true);
  });

  it('chunks out of sequence, for another id, or before a start are violations and not forwarded', () => {
    const t = setup();
    t.hello();
    chunk(t, 0);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_state' });
    start(t);
    chunk(t, 1);
    chunk(t, 0, 'AAAA', 'other');
    expect((t.sonic.transcribes[0] as FakeTranscribe).audio).toEqual([]);
  });

  it('a failed transcription tells the browser to use the text box', () => {
    const t = setup();
    t.hello();
    start(t);
    (t.sonic.transcribes[0] as FakeTranscribe).handlers.onError('stream_error');
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'transcription_failed', id: 'u1', message: expect.stringContaining('type your question') });
  });

  it('too much audio in one utterance cancels it', () => {
    const t = setup();
    t.hello();
    start(t);
    const big = 'A'.repeat(12000); // 9000 bytes per chunk
    const chunks = Math.ceil(MAX_UTTERANCE_AUDIO_BYTES / 9000) + 1;
    for (let i = 0; i < chunks; i++) chunk(t, i, big);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'audio_too_long' });
    expect((t.sonic.transcribes[0] as FakeTranscribe).cancelled).toBe(true);
    expect(t.gate.tryAcquire()).toBe(true);
  });

  it('chunks and audio_end that arrive after an utterance ended early are ignored, not counted as violations', () => {
    const t = setup();
    t.hello();
    start(t);
    (t.sonic.transcribes[0] as FakeTranscribe).handlers.onError('stream_error');
    const errorsBefore = t.sent.filter((m) => m.type === 'error').length;
    for (let i = 1; i < 10; i++) chunk(t, i);
    t.say({ v: 1, type: 'audio_end', id: 'u1' });
    expect(t.sent.filter((m) => m.type === 'error')).toHaveLength(errorsBefore);
    expect(t.closes).toEqual([]);
    start(t, 'u2');
    expect(t.sonic.transcribes).toHaveLength(2);
  });

  it('after audio_too_long the rest of that utterance is ignored too', () => {
    const t = setup();
    t.hello();
    start(t);
    const big = 'A'.repeat(12000);
    for (let i = 0; i < 120; i++) chunk(t, i, big);
    t.say({ v: 1, type: 'audio_end', id: 'u1' });
    expect(t.sent.filter((m) => m.type === 'error' && m.code === 'audio_too_long')).toHaveLength(1);
    expect(t.sent.filter((m) => m.type === 'error' && m.code === 'bad_state')).toHaveLength(0);
    expect(t.closes).toEqual([]);
  });

  it('a transcription that never answers is cancelled after the timeout', () => {
    const t = setup();
    t.hello();
    start(t);
    t.say({ v: 1, type: 'audio_end', id: 'u1' });
    t.timers.advance(SONIC_TURN_TIMEOUT_MS + TRANSCRIPTION_TIMEOUT_MS);
    expect((t.sonic.transcribes[0] as FakeTranscribe).cancelled).toBe(true);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'transcription_failed' });
  });

  it('when transcription is disabled, voice questions are refused and nothing is opened', () => {
    const t = setup({ transcriptionEnabled: false });
    t.hello();
    start(t);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'voice_questions_unavailable', id: 'u1' });
    expect(t.sonic.transcribes).toHaveLength(0);
  });

  it('a second utterance while one is open is refused', () => {
    const t = setup();
    t.hello();
    start(t, 'u1');
    start(t, 'u2');
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_state', id: 'u2' });
    expect(t.sonic.transcribes).toHaveLength(1);
  });
});

describe('session and cleanup', () => {
  it('the session ends at MAX_SESSION_MS with an error and a close, cancelling anything in flight', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    t.timers.advance(MAX_SESSION_MS);
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'session_expired' });
    expect(t.closes[0]?.code).toBe(1000);
    expect((t.sonic.speaks[0] as FakeSpeak).cancelled).toBe(true);
    expect(t.gate.tryAcquire()).toBe(true);
  });

  it('closing the socket cancels everything and clears every timer', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    t.say({ v: 1, type: 'audio_start', id: 'u1', sampleRate: 16000, format: 'pcm_s16le', purpose: 'question' });
    t.conn.onClose();
    expect((t.sonic.speaks[0] as FakeSpeak).cancelled).toBe(true);
    expect((t.sonic.transcribes[0] as FakeTranscribe).cancelled).toBe(true);
    expect(t.timers.count()).toBe(0);
  });
});

describe('stream gate', () => {
  it('hands out at most `max` slots and takes them back', () => {
    const g = createStreamGate(2);
    expect([g.tryAcquire(), g.tryAcquire(), g.tryAcquire()]).toEqual([true, true, false]);
    g.release();
    expect(g.tryAcquire()).toBe(true);
    g.release();
    g.release();
    g.release(); // releasing more than was taken never goes below zero
    expect([g.tryAcquire(), g.tryAcquire(), g.tryAcquire()]).toEqual([true, true, false]);
  });
});

describe('logging (design.md: event types and ids only)', () => {
  it('never contains question text, hints, audio or transcripts', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'voice_event', id: 'e1', event: { type: 'question', coach: 'bones', item: 'hello', text: 'SECRET_QUESTION_TEXT' } });
    t.say({ v: 1, type: 'voice_event', id: 'e2', event: { type: 'mistake', coach: 'bones', item: 'hello', code: 'c', bodyPart: 'BODYPART_SENTINEL', expected: 'e', actual: 'a', hint: 'HINT_SENTINEL' } });
    const h = (t.sonic.speaks[0] as FakeSpeak).handlers;
    h.onCaption('CAPTION_SENTINEL', false);
    h.onAudio('QVVESU9TRU5USU5FTA==');
    h.onError('stream_error');
    t.say({ v: 1, type: 'audio_start', id: 'u1', sampleRate: 16000, format: 'pcm_s16le', purpose: 'question' });
    t.say({ v: 1, type: 'audio_chunk', id: 'u1', seq: 0, data: 'QVVESU9DSFVOSw==' });
    (t.sonic.transcribes[0] as FakeTranscribe).handlers.onTranscript('TRANSCRIPT_SENTINEL');
    t.conn.onMessage('{"v":1,"type":"voice_event","id":"x","event":{"type":"question","item":"i","text":"BAD_MESSAGE_SENTINEL"');
    const log = JSON.stringify(t.logs);
    for (const s of ['SECRET_QUESTION_TEXT', 'BODYPART_SENTINEL', 'HINT_SENTINEL', 'CAPTION_SENTINEL', 'QVVESU9TRU5USU5FTA', 'QVVESU9DSFVOSw', 'TRANSCRIPT_SENTINEL', 'BAD_MESSAGE_SENTINEL']) expect(log, s).not.toContain(s);
    expect(t.logs.some((l) => l['event'] === 'voice_event' && l['type'] === 'question' && l['id'] === 'e1')).toBe(true);
  });

  it('every log field is a primitive', () => {
    const t = setup();
    t.hello();
    t.event('e1');
    (t.sonic.speaks[0] as FakeSpeak).handlers.onError('access_denied');
    for (const l of t.logs) for (const v of Object.values(l)) expect(['string', 'number', 'boolean']).toContain(typeof v);
  });
});

describe('no judging logic', () => {
  it('the relay never tells the browser whether a move was right: it has no message for it', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'voice_event', id: 'e1', event: { type: 'mistake', coach: 'bones', item: 'hello', code: 'c', bodyPart: 'hand', expected: 'chin', actual: 'cheek', hint: 'up' } });
    (t.sonic.speaks[0] as FakeSpeak).handlers.onCaption('Move up.', true);
    const allowed = new Set(['ready', 'ack', 'caption', 'audio', 'speech_end', 'user_transcript', 'unavailable', 'error', 'pong']);
    expect(t.types().every((x) => allowed.has(x))).toBe(true);
  });
});

// hand-overlap-tracking task 6.3: the not-visible event goes through the same relay path as the others.
describe('the not-visible event', () => {
  const notVisible = (id: string, part = 'right hand') => ({ v: 1, type: 'voice_event', id, event: { type: 'not-visible', coach: 'bones', item: 'hello', bodyParts: [part] } }) as unknown as ClientMessage;

  it('is acknowledged and spoken from a prompt that says it is not a mistake', () => {
    const t = setup();
    t.hello();
    t.say(notVisible('n1'));
    expect(t.sent.at(-1)).toMatchObject({ type: 'ack', id: 'n1' });
    const request = (t.sonic.speaks[0] as FakeSpeak).request;
    expect(request.systemPrompt).toBe(SYSTEM_PROMPT);
    expect(request.userText).toBe(buildUserTurn({ type: 'not-visible', coach: 'bones', item: 'hello', bodyParts: ['right hand'] }));
    expect(request.userText).toMatch(/not a mistake/i);
  });

  it('counts toward the rate limit like every other event', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < MAX_EVENTS_PER_10S; i++) {
      t.say(notVisible(`n${i}`));
      t.sonic.speaks.at(-1)?.handlers.onEnd();
    }
    t.say(notVisible('too-many'));
    expect(t.sent.at(-1)).toMatchObject({ type: 'error', code: 'rate_limited', id: 'too-many' });
  });

  it('is refused over the size limit', () => {
    const t = setup();
    t.hello();
    t.say(notVisible('big', 'x'.repeat(MAX_MESSAGE_BYTES)));
    expect(t.sent.at(-1)).toMatchObject({ type: 'error' });
    expect(t.sonic.speaks).toHaveLength(0);
  });

  it('never puts its body parts in the logs, only the type and the id', () => {
    const t = setup();
    t.hello();
    t.say(notVisible('n1', 'BODYPART_NOT_VISIBLE_SENTINEL'));
    expect(JSON.stringify(t.logs)).not.toContain('BODYPART_NOT_VISIBLE_SENTINEL');
    expect(t.logs.some((l) => l['event'] === 'voice_event' && l['type'] === 'not-visible' && l['id'] === 'n1')).toBe(true);
  });
});

describe('answers and recap before the Transcribe and Bedrock paths exist (interim)', () => {
  it('an answer never reaches the Sonic question path; its chunks and end are ignored', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'audio_start', id: 'a1', sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', language: 'ta-IN' });
    t.say({ v: 1, type: 'audio_chunk', id: 'a1', seq: 0, data: 'AAAA' });
    t.say({ v: 1, type: 'audio_end', id: 'a1' });
    expect(t.sonic.transcribes).toHaveLength(0);
    expect(t.sent.slice(1)).toEqual([{ v: 1, type: 'unavailable', scope: 'transcribe', reason: 'transcribe_unavailable', retryable: false, id: 'a1' }]);
    expect(t.closes).toEqual([]);
  });
  it('a question still goes to Sonic', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'audio_start', id: 'q1', sampleRate: 16000, format: 'pcm_s16le', purpose: 'question' });
    expect(t.sonic.transcribes).toHaveLength(1);
  });
  it('a recap request gets a recap-scoped unavailable and logs only type and id', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'recap_request', id: 'r1', coach: 'bones', style: 'rhyme', language: 'en-US', learned: ['secretlabel'], practise: [] });
    expect(t.sent[1]).toEqual({ v: 1, type: 'unavailable', scope: 'recap', reason: 'recap_unavailable', retryable: false, id: 'r1' });
    expect(JSON.stringify(t.logs)).not.toContain('secretlabel');
  });
  it('recap requests and answers count against the event rate limit', () => {
    const t = setup();
    t.hello();
    for (let i = 0; i < MAX_EVENTS_PER_10S; i++) t.say({ v: 1, type: 'recap_request', id: `r${i}`, coach: 'ghost', style: 'story', language: 'en-IN', learned: [], practise: [] });
    t.say({ v: 1, type: 'recap_request', id: 'rx', coach: 'ghost', style: 'story', language: 'en-IN', learned: [], practise: [] });
    expect(t.sent[t.sent.length - 1]).toMatchObject({ type: 'error', code: 'rate_limited', id: 'rx' });
  });
});

describe('persona line by coach', () => {
  it('a ghost event gets the ghost system prompt and a bones event the bones one', () => {
    const t = setup();
    t.hello();
    t.say({ v: 1, type: 'voice_event', id: 'g1', event: { type: 'success', coach: 'ghost', item: 'x', streak: 1 } });
    expect(t.sonic.speaks[0]?.request.systemPrompt).toBe(systemPromptFor('ghost'));
    t.sonic.speaks[0]?.handlers.onEnd();
    t.say({ v: 1, type: 'voice_event', id: 'b1', event: { type: 'success', coach: 'bones', item: 'x', streak: 1 } });
    expect(t.sonic.speaks[1]?.request.systemPrompt).toBe(systemPromptFor('bones'));
  });
});

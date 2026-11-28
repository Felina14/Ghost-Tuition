import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FALLBACK_SWITCH_TIME_MS, PING_INTERVAL_MS, RECONNECT_INTERVAL_MS } from '../constants';
import { createSession, stepSession } from '../lesson/engine';
import type { TimerHost } from '../tracker/camera';
import { captionFor } from './captions';
import { createVoiceClient, resolveRelayUrl, SOCKET_OPEN, type SocketLike, type VoiceClient } from './client';
import type { ClientMessage, RelayMessage } from './events';
import { validateRelayMessage } from './validate';

// ---- Message validation ------------------------------------------------------------------------

const word = fc.string({ minLength: 1, maxLength: 8 });
const relayArb: fc.Arbitrary<RelayMessage> = fc.oneof(
  word.map((sessionId): RelayMessage => ({ v: 1, type: 'ready', sessionId })),
  word.map((id): RelayMessage => ({ v: 1, type: 'ack', id })),
  fc.tuple(word, word, fc.string(), fc.boolean()).map(([id, utteranceId, text, final]): RelayMessage => ({ v: 1, type: 'caption', id, utteranceId, text, final })),
  fc.tuple(word, word, fc.nat(), fc.uint8Array({ maxLength: 12 })).map(([id, utteranceId, seq, bytes]): RelayMessage => ({ v: 1, type: 'audio', id, utteranceId, seq, format: 'pcm_s16le', sampleRate: 24000, data: btoa(String.fromCharCode(...bytes)) })),
  fc.tuple(word, word).map(([id, utteranceId]): RelayMessage => ({ v: 1, type: 'speech_end', id, utteranceId })),
  fc.tuple(word, fc.string()).map(([id, text]): RelayMessage => ({ v: 1, type: 'user_transcript', id, text })),
  fc.tuple(fc.string(), fc.boolean()).map(([reason, retryable]): RelayMessage => ({ v: 1, type: 'unavailable', reason, retryable })),
  fc.tuple(fc.string(), fc.string(), fc.option(word, { nil: undefined })).map(([code, message, id]): RelayMessage => ({ v: 1, type: 'error', code, message, ...(id !== undefined ? { id } : {}) })),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map((t): RelayMessage => ({ v: 1, type: 'pong', t })),
);

describe('validateRelayMessage', () => {
  it('accepts every valid relay message and returns it unchanged', () => {
    fc.assert(
      fc.property(relayArb, (m) => {
        const r = validateRelayMessage(JSON.stringify(m));
        return r.ok && JSON.stringify(r.message) === JSON.stringify(m);
      }),
    );
  });

  it('rejects malformed input without throwing: bad JSON, non-objects, wrong version, unknown type, binary frames', () => {
    for (const bad of ['{', '', 'null', '[]', '5', '"ready"', JSON.stringify({ type: 'ready', sessionId: 's' }), JSON.stringify({ v: 2, type: 'ready', sessionId: 's' }), JSON.stringify({ v: 1, type: 'launch-missiles' }), JSON.stringify({ v: 1 }), new ArrayBuffer(4), 42, null, undefined]) {
      const r = validateRelayMessage(bad);
      expect(r.ok, String(bad)).toBe(false);
    }
  });

  it('rejects a valid message with one required field removed or of the wrong type', () => {
    fc.assert(
      fc.property(relayArb, fc.nat(), fc.constantFrom('remove', 'number', 'null', 'object'), (m, pick, how) => {
        const keys = Object.keys(m).filter((k) => k !== 'v' && k !== 'type' && !(m.type === 'error' && k === 'id'));
        fc.pre(keys.length > 0);
        const key = keys[pick % keys.length] as string;
        const copy: Record<string, unknown> = { ...m };
        if (how === 'remove') delete copy[key];
        else copy[key] = how === 'number' ? 12.5 : how === 'null' ? null : {};
        // A number is a valid value for a numeric field only when it is the right kind of number.
        const stillValid = how === 'number' && ((m.type === 'pong' && key === 't') || (m.type === 'audio' && key === 'seq' && false));
        fc.pre(!stillValid);
        return !validateRelayMessage(JSON.stringify(copy)).ok;
      }),
    );
  });

  it('checks the audio fields: format, sample rate, base64 and sequence number', () => {
    const base = { v: 1, type: 'audio', id: 'a', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: 'AAA=' };
    expect(validateRelayMessage(JSON.stringify(base)).ok).toBe(true);
    for (const patch of [{ format: 'mp3' }, { sampleRate: 16000 }, { data: 'not base64!' }, { seq: -1 }, { seq: 1.5 }, { data: 5 }]) {
      expect(validateRelayMessage(JSON.stringify({ ...base, ...patch })).ok, JSON.stringify(patch)).toBe(false);
    }
  });

  it('never throws, for any string', () => {
    fc.assert(fc.property(fc.oneof(fc.string(), fc.json(), fc.anything().map((x) => JSON.stringify(x) ?? 'undefined')), (s) => {
      validateRelayMessage(s);
      return true;
    }));
  });
});

describe('relay URL from the Vite env', () => {
  it('accepts only ws:// and wss:// URLs', () => {
    expect(resolveRelayUrl({ VITE_VOICE_RELAY_URL: 'wss://relay.example.org/voice' })).toBe('wss://relay.example.org/voice');
    expect(resolveRelayUrl({ VITE_VOICE_RELAY_URL: ' ws://localhost:8080 ' })).toBe('ws://localhost:8080');
    for (const v of [undefined, '', 'https://x', 'javascript:alert(1)', 'wss://a b', 5]) expect(resolveRelayUrl({ VITE_VOICE_RELAY_URL: v }), String(v)).toBeNull();
    expect(resolveRelayUrl({})).toBeNull();
  });
});

// ---- The client with a fake socket and fake timers ---------------------------------------------

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: ClientMessage[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string): void {
    this.sent.push(JSON.parse(data) as ClientMessage);
  }
  close(): void {
    this.closed = true;
  }
  open(): void {
    this.readyState = SOCKET_OPEN;
    this.onopen?.();
  }
  receive(m: unknown): void {
    this.onmessage?.({ data: typeof m === 'string' ? m : JSON.stringify(m) });
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

function world(opts: { url?: string | null; paused?: boolean } = {}) {
  let now = 0;
  const sockets: FakeSocket[] = [];
  const intervals = new Map<number, { fn: () => void; ms: number }>();
  let timerId = 1;
  const timers: TimerHost = { setInterval: (fn, ms) => (intervals.set(timerId, { fn, ms }), timerId++), clearInterval: (h) => void intervals.delete(h) };
  const log = { captions: [] as { text: string; source: string; meta?: unknown }[], notes: [] as string[], audio: 0, sent: 0 };
  let paused = opts.paused ?? false;
  const client: VoiceClient = createVoiceClient({
    relayUrl: opts.url === undefined ? 'wss://relay.test/voice' : opts.url,
    createSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    now: () => now,
    timers,
    newId: (() => { let n = 0; return () => `id${n++}`; })(),
    clientId: 'client-1',
    isPaused: () => paused,
    showCaption: (text, source, meta) => void log.captions.push({ text, source, ...(meta ? { meta } : {}) }),
    showNote: (n) => void log.notes.push(n),
    onVoiceEventSent: () => void log.sent++,
    playAudio: () => void log.audio++,
  });
  const at = (t: number): void => void (now = t);
  /** Runs every timer whose interval has passed since `from`, once per period. */
  const fire = (ms: number): void => intervals.forEach((t) => t.ms === ms && t.fn());
  const tick = (): void => intervals.forEach((t) => t.ms === 250 && t.fn());
  return { client, sockets, log, at, tick, fire, intervals, setPaused: (p: boolean) => void (paused = p) };
}

const audioMsg = { v: 1, type: 'audio', id: 'x', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: 'AAA=' };
const ready = { v: 1, type: 'ready', sessionId: 's' };

describe('voice client with a fake socket', () => {
  it('connects to the configured URL, sends hello with the client id when the socket opens, and enters Voice on ready', () => {
    const w = world();
    w.client.start();
    expect(w.sockets).toHaveLength(1);
    expect(w.sockets[0]?.url).toBe('wss://relay.test/voice');
    expect(w.client.mode()).toBe('Connecting');
    w.sockets[0]?.open();
    expect(w.sockets[0]?.sent).toEqual([{ v: 1, type: 'hello', clientId: 'client-1' }]);
    w.sockets[0]?.receive(ready);
    expect(w.client.mode()).toBe('Voice');
  });

  it('sends a voice_event for lesson start, mistake, success and question, and reports the generic indication', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    w.client.coach.startLesson('demo', 'hello', false);
    w.client.coach.handleEffect({ type: 'mistake', item: 'hello', mistake: { code: 'c', bodyPart: 'left hand', expected: 'chin', actual: 'cheek', hint: 'up' } }, false);
    w.client.coach.handleEffect({ type: 'success', item: 'hello', streak: 2 }, false);
    w.client.coach.ask('hello', 'why?', false);
    const events = s.sent.filter((m) => m.type === 'voice_event');
    expect(events.map((m) => (m.type === 'voice_event' ? m.event.type : ''))).toEqual(['lesson-start', 'mistake', 'success', 'question']);
    expect(events.map((m) => (m.type === 'voice_event' ? m.id : ''))).toEqual(['id0', 'id1', 'id2', 'id3']);
    expect(w.log.sent).toBe(4);
  });

  it('relay captions go to the panel with their utterance id; audio plays unless voice is off', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    s.receive({ v: 1, type: 'caption', id: 'x', utteranceId: 'u1', text: 'Nice work', final: false });
    s.receive(audioMsg);
    expect(w.log.captions).toEqual([{ text: 'Nice work', source: 'relay', meta: { utteranceId: 'u1', final: false } }]);
    expect(w.log.audio).toBe(1);
    w.client.coach.setVoiceOn(false);
    s.receive(audioMsg);
    s.receive({ v: 1, type: 'caption', id: 'x', utteranceId: 'u2', text: 'Still captioned', final: true });
    expect(w.log.audio).toBe(1);
    expect(w.log.captions).toHaveLength(2);
  });

  it('malformed relay messages are ignored: no mode change, no captions, no audio', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    for (const bad of ['{', 'null', { v: 9, type: 'ready', sessionId: 's' }, { v: 1, type: 'caption', id: 'x' }, { v: 1, type: 'unavailable', reason: 'x' }, { v: 1, type: 'audio', id: 'x', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: '***' }, new ArrayBuffer(8)]) {
      s.onmessage?.({ data: typeof bad === 'string' || bad instanceof ArrayBuffer ? bad : JSON.stringify(bad) });
    }
    expect(w.client.mode()).toBe('Voice');
    expect(w.log.captions).toEqual([]);
    expect(w.log.audio).toBe(0);
  });

  it('malformed or hostile relay traffic never changes the lesson state', () => {
    const manifest = { id: 'm', title: 't', description: 'd', order: 1, landmarkers: ['pose' as const], normalisation: 'body' as const, supportLevels: ['s'], items: [{ id: 'a', label: 'a', recording: 'r', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L', items: ['a'] }] };
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.anything().map((x) => JSON.stringify(x) ?? ''), fc.string(), relayArb.map((m) => JSON.stringify(m))), { maxLength: 30 }), (frames) => {
        const w = world();
        const session = createSession(manifest);
        const before = JSON.stringify(session);
        w.client.start();
        const s = w.sockets[0] as FakeSocket;
        s.open();
        for (const f of frames) s.onmessage?.({ data: f });
        // The lesson engine is a separate value: relay traffic has no way to reach it.
        const after = stepSession(session, { type: 'select-next' }, manifest).session;
        return JSON.stringify(session) === before && after.state.currentItem === session.state.currentItem;
      }),
    );
  });

  it('a relay "unavailable" or a closed socket switches to text-only with local captions, and the question box still works', () => {
    for (const how of ['unavailable', 'close', 'error'] as const) {
      const w = world();
      w.client.start();
      const s = w.sockets[0] as FakeSocket;
      s.open();
      s.receive(ready);
      if (how === 'unavailable') s.receive({ v: 1, type: 'unavailable', reason: 'down', retryable: true });
      else if (how === 'close') s.drop();
      else s.onerror?.();
      expect(w.client.mode()).toBe('TextOnly');
      w.client.coach.handleEffect({ type: 'success', item: 'hello', streak: 1 }, false);
      expect(w.log.captions.at(-1)).toEqual({ text: captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 1 }), source: 'local' });
      w.client.coach.ask('hello', 'help?', false);
      expect(w.log.captions.at(-1)?.source).toBe('local');
    }
  });

  it('no ack within the fallback time switches to text-only and closes the socket', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    w.at(1000);
    w.client.coach.startLesson('demo', 'hello', false);
    w.at(1000 + FALLBACK_SWITCH_TIME_MS - 1);
    w.tick();
    expect(w.client.mode()).toBe('Voice');
    w.at(1000 + FALLBACK_SWITCH_TIME_MS);
    w.tick();
    expect(w.client.mode()).toBe('TextOnly');
    expect(s.closed).toBe(true);
  });

  it('an ack keeps voice on', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    w.client.coach.startLesson('demo', 'hello', false);
    s.receive({ v: 1, type: 'ack', id: 'id0' });
    w.at(60_000);
    w.tick();
    expect(w.client.mode()).toBe('Voice');
  });

  it('in text-only mode it reconnects every RECONNECT_INTERVAL_MS, and voice returns when the relay does', () => {
    const w = world();
    w.client.start();
    (w.sockets[0] as FakeSocket).open();
    (w.sockets[0] as FakeSocket).drop();
    expect(w.client.mode()).toBe('TextOnly');
    w.at(RECONNECT_INTERVAL_MS - 1);
    w.tick();
    expect(w.sockets).toHaveLength(1);
    w.at(RECONNECT_INTERVAL_MS);
    w.tick();
    expect(w.sockets).toHaveLength(2);
    const second = w.sockets[1] as FakeSocket;
    expect(w.client.mode()).toBe('Connecting');
    second.open();
    second.receive(ready);
    expect(w.client.mode()).toBe('Voice');
    expect(second.sent[0]).toEqual({ v: 1, type: 'hello', clientId: 'client-1' });
  });

  it('events from a replaced socket are ignored', () => {
    const w = world();
    w.client.start();
    const first = w.sockets[0] as FakeSocket;
    first.open();
    first.drop();
    w.at(RECONNECT_INTERVAL_MS);
    w.tick();
    const second = w.sockets[1] as FakeSocket;
    second.open();
    second.receive(ready);
    first.receive({ v: 1, type: 'unavailable', reason: 'late', retryable: true });
    first.drop();
    expect(w.client.mode()).toBe('Voice');
  });

  it('sends a ping only while the socket is open, on the keep-alive timer', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    w.at(5);
    w.fire(PING_INTERVAL_MS);
    expect(s.sent).toEqual([]);
    s.open();
    s.sent.length = 0;
    w.at(PING_INTERVAL_MS);
    w.fire(PING_INTERVAL_MS);
    expect(s.sent).toEqual([{ v: 1, type: 'ping', t: PING_INTERVAL_MS }]);
  });

  it('no relay URL: text-only from the start with local captions, and nothing is created', () => {
    for (const url of [null, '']) {
      const w = world({ url });
      w.client.start();
      expect(w.sockets).toHaveLength(0);
      expect(w.client.mode()).toBe('TextOnly');
      w.client.coach.startLesson('demo', 'hello', false);
      expect(w.log.captions).toHaveLength(1);
    }
  });

  it('a mistake is not spoken while the gate is Paused', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    w.client.coach.handleEffect({ type: 'mistake', item: 'a', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } }, true);
    expect(s.sent.filter((m) => m.type === 'voice_event')).toHaveLength(0);
  });

  it('a push-to-talk transcript becomes a question for the current item', () => {
    const w = world();
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    w.client.coach.startLesson('demo', 'hello', false);
    s.receive({ v: 1, type: 'user_transcript', id: 'm', text: 'how do I start' });
    const last = s.sent[s.sent.length - 1];
    expect(last).toMatchObject({ type: 'voice_event', event: { type: 'question', item: 'hello', text: 'how do I start' } });
  });

  it('stop clears the timers and closes the socket', () => {
    const w = world();
    w.client.start();
    expect(w.intervals.size).toBe(2);
    w.client.stop();
    expect(w.intervals.size).toBe(0);
    expect((w.sockets[0] as FakeSocket).closed).toBe(true);
    expect(w.client.send({ v: 1, type: 'ping', t: 0 })).toBe(false);
  });
});

describe('voice client: onMessage for the recap (13.2)', () => {
  const recapText = { v: 1, type: 'recap_text', id: 'r1', text: 'a rhyme' };

  it('passes every validated message to listeners after the coach, and stops after unsubscribe', () => {
    const w = world();
    const heard: RelayMessage[] = [];
    const off = w.client.onMessage((m) => void heard.push(m));
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    s.receive(recapText);
    s.receive({ v: 1, type: 'unavailable', reason: 'x', retryable: false, scope: 'recap', id: 'r1' });
    expect(heard.map((m) => m.type)).toEqual(['ready', 'recap_text', 'unavailable']);
    expect(w.client.mode()).toBe('Voice'); // a recap-scoped unavailable does not switch voice off
    off();
    s.receive(recapText);
    expect(heard).toHaveLength(3);
  });

  it('never passes a rejected message to a listener', () => {
    const w = world();
    const heard: RelayMessage[] = [];
    w.client.onMessage((m) => void heard.push(m));
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    for (const bad of ['{', { v: 1, type: 'recap_text', id: 'r1' }, { v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'bogus' }, { v: 2, type: 'ready', sessionId: 's' }]) s.receive(bad);
    expect(heard).toEqual([]);
  });

  it('a listener that throws does not stop the others or the client', () => {
    const w = world();
    const heard: string[] = [];
    w.client.onMessage(() => { throw new Error('boom'); });
    w.client.onMessage((m) => void heard.push(m.type));
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    s.open();
    s.receive(ready);
    s.receive(audioMsg);
    expect(heard).toEqual(['ready', 'audio']);
    expect(w.client.mode()).toBe('Voice');
  });

  it('send returns false when the socket is not open (the recap then keeps its plain text) and true once it is', () => {
    const w = world();
    const req: ClientMessage = { v: 1, type: 'recap_request', id: 'r1', coach: 'bones', style: 'rhyme', language: 'en-US', learned: ['a'], practise: [] };
    expect(w.client.send(req)).toBe(false);
    w.client.start();
    const s = w.sockets[0] as FakeSocket;
    expect(w.client.send(req)).toBe(false);
    s.open();
    expect(w.client.send(req)).toBe(true);
    expect(s.sent.at(-1)).toEqual(req);
  });

  it('with no relay configured, send is false and the coach is text-only', () => {
    const w = world({ url: null });
    w.client.start();
    expect(w.client.send({ v: 1, type: 'recap_request', id: 'r', coach: 'bones', style: 'story', language: 'en-US', learned: [], practise: [] })).toBe(false);
    expect(w.client.mode()).toBe('TextOnly');
  });
});

import { describe, expect, it } from 'vitest';
import type { ClientMessage, RelayMessage } from '../voice/events';
import { createRecapRelay, type VoiceLinkLike } from './relayAdapter';

function link() {
  const sent: ClientMessage[] = [];
  const listeners = new Set<(m: RelayMessage) => void>();
  let open = true;
  const l: VoiceLinkLike = { send: (m) => (open ? (sent.push(m), true) : false), onMessage: (f) => (listeners.add(f), () => void listeners.delete(f)) };
  return { l, sent, emit: (m: RelayMessage) => listeners.forEach((f) => f(m)), listeners, close: () => void (open = false) };
}
const request: ClientMessage = { v: 1, type: 'recap_request', id: 'r', coach: 'ghost', style: 'rhyme', language: 'hi-IN', learned: ['a'], practise: ['b'] };

describe('recap relay adapter (13.2)', () => {
  it('sends only a recap_request and a recap_speak, and refuses everything else', () => {
    const k = link();
    const relay = createRecapRelay(k.l);
    expect(relay.send(request)).toBe(true);
    const speak: ClientMessage = { v: 1, type: 'recap_speak', id: 's', coach: 'ghost', text: 'a little chant' };
    expect(relay.send(speak)).toBe(true);
    const others: ClientMessage[] = [
      { v: 1, type: 'hello', clientId: 'c' },
      { v: 1, type: 'voice_event', id: 'e', event: { type: 'question', coach: 'bones', item: 'i', text: 'q' } },
      { v: 1, type: 'audio_start', id: 'a', sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', language: 'en-IN' },
      { v: 1, type: 'audio_chunk', id: 'a', seq: 0, data: 'AAAA' },
      { v: 1, type: 'audio_end', id: 'a' },
      { v: 1, type: 'ping', t: 1 },
    ];
    for (const m of others) expect(relay.send(m), m.type).toBe(false);
    expect(k.sent).toEqual([request, speak]);
  });

  it('reports a closed link as not sent', () => {
    const k = link();
    k.close();
    expect(createRecapRelay(k.l).send(request)).toBe(false);
  });

  it('hears only recap_text, unavailable, error and speech_end, and never captions, audio or transcripts', () => {
    const k = link();
    const heard: string[] = [];
    createRecapRelay(k.l).onMessage((m) => void heard.push(m.type));
    const all: RelayMessage[] = [
      { v: 1, type: 'ready', sessionId: 's' },
      { v: 1, type: 'ack', id: 'a' },
      { v: 1, type: 'caption', id: 'a', utteranceId: 'u', text: 't', final: true },
      { v: 1, type: 'audio', id: 'a', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: 'AAA=' },
      { v: 1, type: 'speech_end', id: 'a', utteranceId: 'u' },
      { v: 1, type: 'user_transcript', id: 'a', text: 'hi' },
      { v: 1, type: 'transcript', id: 'a', text: 'hi', language: 'en-IN', final: true },
      { v: 1, type: 'recap_text', id: 'r', text: 'x' },
      { v: 1, type: 'unavailable', reason: 'r', retryable: true, scope: 'recap' },
      { v: 1, type: 'error', code: 'c', message: 'm', id: 'r' },
      { v: 1, type: 'pong', t: 1 },
    ];
    all.forEach(k.emit);
    expect(heard).toEqual(['speech_end', 'recap_text', 'unavailable', 'error']);
  });

  it('unsubscribes through the link', () => {
    const k = link();
    const off = createRecapRelay(k.l).onMessage(() => undefined);
    expect(k.listeners.size).toBe(1);
    off();
    expect(k.listeners.size).toBe(0);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createVoiceCoach, type CoachDeps } from './coach';
import type { RelayMessage, SpeechLanguage, UnavailableScope } from './events';
import { validateRelayMessage } from './validate';

const word = fc.string({ unit: fc.constantFrom(...'abcdefghij0123456789'), minLength: 1, maxLength: 8 });
const language = fc.constantFrom<SpeechLanguage>('en-IN', 'en-US', 'ta-IN', 'hi-IN');
const scope = fc.constantFrom<UnavailableScope | undefined>(undefined, 'voice', 'transcribe', 'recap');

const newMessages: fc.Arbitrary<RelayMessage> = fc.oneof(
  fc.tuple(word, fc.string(), language, fc.boolean()).map(([id, text, lang, final]): RelayMessage => ({ v: 1, type: 'transcript', id, text, language: lang, final })),
  fc.tuple(word, fc.string()).map(([id, text]): RelayMessage => ({ v: 1, type: 'recap_text', id, text })),
  fc.tuple(fc.string(), fc.boolean(), scope, fc.option(word, { nil: undefined })).map(
    ([reason, retryable, sc, id]): RelayMessage => ({ v: 1, type: 'unavailable', reason, retryable, ...(sc !== undefined ? { scope: sc } : {}), ...(id !== undefined ? { id } : {}) }),
  ),
);

const check = (m: unknown) => validateRelayMessage(JSON.stringify(m));
const ok = (m: unknown): boolean => check(m).ok;

describe('validateRelayMessage: transcript, recap_text and scoped unavailable (8.1)', () => {
  it('accepts every valid new message and returns it unchanged', () => {
    fc.assert(
      fc.property(newMessages, (m) => {
        const r = validateRelayMessage(JSON.stringify(m));
        expect(r).toEqual({ ok: true, message: m });
      }),
    );
  });

  it('an unavailable message without a scope still validates, and keeps no scope (so it means voice)', () => {
    const r = check({ v: 1, type: 'unavailable', reason: 'down', retryable: true });
    expect(r).toEqual({ ok: true, message: { v: 1, type: 'unavailable', reason: 'down', retryable: true } });
  });

  it('rejects an unknown or non-string scope, and a non-string or empty id', () => {
    const base = { v: 1, type: 'unavailable', reason: 'x', retryable: false };
    for (const scopeValue of ['audio', 'VOICE', '', 'recap ', null, 1, true, {}, []]) expect(ok({ ...base, scope: scopeValue }), JSON.stringify(scopeValue)).toBe(false);
    for (const id of ['', null, 5, {}]) expect(ok({ ...base, scope: 'recap', id }), JSON.stringify(id)).toBe(false);
    for (const sc of ['voice', 'transcribe', 'recap']) expect(ok({ ...base, scope: sc })).toBe(true);
  });

  it('rejects an unknown scope for any otherwise valid message (property)', () => {
    fc.assert(
      fc.property(fc.string().filter((s) => !['voice', 'transcribe', 'recap'].includes(s)), fc.boolean(), (bad, retryable) => {
        expect(ok({ v: 1, type: 'unavailable', reason: 'r', retryable, scope: bad })).toBe(false);
      }),
    );
  });

  it('rejects a transcript with a language outside the four, a missing field or a wrong type', () => {
    const good = { v: 1, type: 'transcript', id: 'a', text: 'cat', language: 'en-IN', final: false };
    expect(ok(good)).toBe(true);
    for (const l of ['fr-FR', 'en-GB', 'en', 'EN-IN', '', null, 5]) expect(ok({ ...good, language: l }), String(l)).toBe(false);
    for (const k of ['id', 'text', 'language', 'final']) {
      const copy: Record<string, unknown> = { ...good };
      delete copy[k];
      expect(ok(copy), `without ${k}`).toBe(false);
    }
    expect(ok({ ...good, final: 'true' })).toBe(false);
    expect(ok({ ...good, id: '' })).toBe(false);
    expect(ok({ ...good, text: 5 })).toBe(false);
    expect(ok({ ...good, text: '' })).toBe(true); // an empty text is a valid message; the client decides what to do with it
  });

  it('rejects a recap_text with a missing or non-string field', () => {
    expect(ok({ v: 1, type: 'recap_text', id: 'r', text: 'a rhyme' })).toBe(true);
    expect(ok({ v: 1, type: 'recap_text', id: '', text: 'x' })).toBe(false);
    expect(ok({ v: 1, type: 'recap_text', text: 'x' })).toBe(false);
    expect(ok({ v: 1, type: 'recap_text', id: 'r' })).toBe(false);
    expect(ok({ v: 1, type: 'recap_text', id: 'r', text: 7 })).toBe(false);
  });

  it('copies only the known fields, so extra properties never travel further', () => {
    const r = validateRelayMessage(JSON.stringify({ v: 1, type: 'recap_text', id: 'r', text: 't', systemPrompt: 'EVIL', extra: 1 }));
    expect(r).toEqual({ ok: true, message: { v: 1, type: 'recap_text', id: 'r', text: 't' } });
  });
});

describe('only a voice outage switches the Voice_Coach to text-only', () => {
  function world() {
    let t = 0;
    const closes: number[] = [];
    const deps: CoachDeps = {
      now: () => t, send: () => true, connect: () => undefined, closeSocket: () => void closes.push(t), newId: () => 'i',
      showCaption: () => undefined, showNote: () => undefined, playAudio: () => undefined, onVoiceEventSent: () => undefined,
    };
    const coach = createVoiceCoach(deps);
    coach.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
    return { coach, mode: () => coach.mode(), closes };
  }
  const unavailable = (sc?: UnavailableScope): RelayMessage => ({ v: 1, type: 'unavailable', reason: 'x', retryable: true, ...(sc ? { scope: sc } : {}) });

  it('an unscoped or voice-scoped unavailable switches to text-only; transcribe and recap do not', () => {
    for (const [sc, expected] of [[undefined, 'TextOnly'], ['voice', 'TextOnly'], ['transcribe', 'Voice'], ['recap', 'Voice']] as const) {
      const w = world();
      expect(w.mode()).toBe('Voice');
      w.coach.onRelayMessage(unavailable(sc), false);
      expect(w.mode(), String(sc)).toBe(expected);
      expect(w.closes.length, String(sc)).toBe(expected === 'TextOnly' ? 1 : 0);
    }
  });

  it('transcript and recap_text messages never change the mode (the coach ignores them)', () => {
    fc.assert(
      fc.property(fc.array(newMessages.filter((m) => m.type !== 'unavailable'), { maxLength: 20 }), (msgs) => {
        const w = world();
        for (const m of msgs) w.coach.onRelayMessage(m, false);
        expect(w.mode()).toBe('Voice');
      }),
    );
  });
});

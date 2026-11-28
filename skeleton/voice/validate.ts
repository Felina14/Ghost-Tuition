import type { RelayMessage, SpeechLanguage, UnavailableScope } from './events';

export type RelayValidation = { readonly ok: true; readonly message: RelayMessage } | { readonly ok: false; readonly reason: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const seq = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const SPEECH_LANGUAGES: readonly SpeechLanguage[] = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'];
const SCOPES: readonly UnavailableScope[] = ['voice', 'transcribe', 'recap'];
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * The client's own check of a message from the Relay (Req 21.11: only the types are shared with the
 * server). Accepts JSON text of one of the eleven relay message types with the right field types, and
 * rejects everything else with a reason. It never throws. Rejected messages are ignored by the caller.
 */
export function validateRelayMessage(data: unknown): RelayValidation {
  if (typeof data !== 'string') return { ok: false, reason: 'not a text frame' };
  let m: unknown;
  try {
    m = JSON.parse(data);
  } catch {
    return { ok: false, reason: 'invalid JSON' };
  }
  if (!isObj(m)) return { ok: false, reason: 'not an object' };
  if (m['v'] !== 1) return { ok: false, reason: 'unsupported protocol version' };
  const bad = (field: string): RelayValidation => ({ ok: false, reason: `${String(m['type'])}: invalid ${field}` });
  switch (m['type']) {
    case 'ready':
      return nonEmpty(m['sessionId']) ? { ok: true, message: { v: 1, type: 'ready', sessionId: m['sessionId'] } } : bad('sessionId');
    case 'ack':
      return nonEmpty(m['id']) ? { ok: true, message: { v: 1, type: 'ack', id: m['id'] } } : bad('id');
    case 'caption':
      if (!nonEmpty(m['id'])) return bad('id');
      if (!nonEmpty(m['utteranceId'])) return bad('utteranceId');
      if (!str(m['text'])) return bad('text');
      if (!bool(m['final'])) return bad('final');
      return { ok: true, message: { v: 1, type: 'caption', id: m['id'], utteranceId: m['utteranceId'], text: m['text'], final: m['final'] } };
    case 'audio':
      if (!nonEmpty(m['id'])) return bad('id');
      if (!nonEmpty(m['utteranceId'])) return bad('utteranceId');
      if (!seq(m['seq'])) return bad('seq');
      if (m['format'] !== 'pcm_s16le') return bad('format');
      if (m['sampleRate'] !== 24000) return bad('sampleRate');
      if (!str(m['data']) || !BASE64.test(m['data'])) return bad('data');
      return { ok: true, message: { v: 1, type: 'audio', id: m['id'], utteranceId: m['utteranceId'], seq: m['seq'], format: 'pcm_s16le', sampleRate: 24000, data: m['data'] } };
    case 'speech_end':
      if (!nonEmpty(m['id'])) return bad('id');
      if (!nonEmpty(m['utteranceId'])) return bad('utteranceId');
      return { ok: true, message: { v: 1, type: 'speech_end', id: m['id'], utteranceId: m['utteranceId'] } };
    case 'user_transcript':
      if (!nonEmpty(m['id'])) return bad('id');
      if (!str(m['text'])) return bad('text');
      return { ok: true, message: { v: 1, type: 'user_transcript', id: m['id'], text: m['text'] } };
    case 'transcript': {
      if (!nonEmpty(m['id'])) return bad('id');
      if (!str(m['text'])) return bad('text');
      const language = SPEECH_LANGUAGES.find((l) => l === m['language']);
      if (language === undefined) return bad('language');
      if (!bool(m['final'])) return bad('final');
      return { ok: true, message: { v: 1, type: 'transcript', id: m['id'], text: m['text'], language, final: m['final'] } };
    }
    case 'recap_text':
      if (!nonEmpty(m['id'])) return bad('id');
      if (!str(m['text'])) return bad('text');
      return { ok: true, message: { v: 1, type: 'recap_text', id: m['id'], text: m['text'] } };
    case 'unavailable': {
      if (!str(m['reason'])) return bad('reason');
      if (!bool(m['retryable'])) return bad('retryable');
      // `scope` says which feature is unavailable. Absent means `voice`. An unknown scope is rejected, so a new
      // kind of message can never be mistaken for a Nova Sonic outage.
      const scope = m['scope'] === undefined ? undefined : SCOPES.find((x) => x === m['scope']);
      if (m['scope'] !== undefined && scope === undefined) return bad('scope');
      if (m['id'] !== undefined && !nonEmpty(m['id'])) return bad('id');
      return {
        ok: true,
        message: { v: 1, type: 'unavailable', reason: m['reason'], retryable: m['retryable'], ...(scope !== undefined ? { scope } : {}), ...(m['id'] !== undefined ? { id: m['id'] as string } : {}) },
      };
    }
    case 'error':
      if (!str(m['code'])) return bad('code');
      if (!str(m['message'])) return bad('message');
      if (m['id'] !== undefined && !str(m['id'])) return bad('id');
      return { ok: true, message: { v: 1, type: 'error', code: m['code'], message: m['message'], ...(m['id'] !== undefined ? { id: m['id'] as string } : {}) } };
    case 'pong':
      return num(m['t']) ? { ok: true, message: { v: 1, type: 'pong', t: m['t'] } } : bad('t');
    default:
      return { ok: false, reason: 'unknown message type' };
  }
}

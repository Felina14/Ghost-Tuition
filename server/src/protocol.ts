import type { ClientMessage, VoiceEvent } from '../../skeleton/voice/events';
import { MAX_FIELD_CHARS, MAX_MESSAGE_BYTES } from './limits';

export type ProtocolErrorCode = 'too_large' | 'bad_json' | 'bad_version' | 'bad_type' | 'bad_field';

export type ParseResult =
  | { readonly ok: true; readonly message: ClientMessage }
  | { readonly ok: false; readonly code: ProtocolErrorCode; /** The connection should be closed, not just told. */ readonly fatal: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, min = 1): v is string => typeof v === 'string' && v.length >= min && v.length <= MAX_FIELD_CHARS;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const bad = (code: ProtocolErrorCode, fatal = false): ParseResult => ({ ok: false, code, fatal });

function voiceEvent(e: unknown): VoiceEvent | null {
  if (!isObj(e)) return null;
  switch (e['type']) {
    case 'lesson-start':
      return text(e['lessonId']) && text(e['item']) ? { type: 'lesson-start', lessonId: e['lessonId'], item: e['item'] } : null;
    case 'mistake':
      return text(e['item']) && text(e['code']) && text(e['bodyPart']) && text(e['expected']) && text(e['actual']) && text(e['hint'])
        ? { type: 'mistake', item: e['item'], code: e['code'], bodyPart: e['bodyPart'], expected: e['expected'], actual: e['actual'], hint: e['hint'] }
        : null;
    case 'success':
      return text(e['item']) && typeof e['streak'] === 'number' && Number.isInteger(e['streak']) && e['streak'] >= 0 && e['streak'] <= 1_000_000
        ? { type: 'success', item: e['item'], streak: e['streak'] }
        : null;
    case 'question':
      return text(e['item']) && text(e['text']) ? { type: 'question', item: e['item'], text: e['text'] } : null;
    default:
      return null;
  }
}

/**
 * Checks one text frame from a browser. The size is checked first (in bytes), then JSON, protocol
 * version, message type and every field (type and length). Only known fields are copied into the
 * result, so extra properties never travel any further. Never throws.
 */
export function parseClientMessage(raw: string): ParseResult {
  if (Buffer.byteLength(raw, 'utf8') > MAX_MESSAGE_BYTES) return bad('too_large', true);
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return bad('bad_json');
  }
  if (!isObj(m)) return bad('bad_json');
  if (m['v'] !== 1) return bad('bad_version');
  switch (m['type']) {
    case 'hello':
      return text(m['clientId']) ? { ok: true, message: { v: 1, type: 'hello', clientId: m['clientId'] } } : bad('bad_field');
    case 'voice_event': {
      const event = voiceEvent(m['event']);
      return text(m['id']) && event ? { ok: true, message: { v: 1, type: 'voice_event', id: m['id'], event } } : bad('bad_field');
    }
    case 'audio_start':
      return text(m['id']) && m['sampleRate'] === 16000 && m['format'] === 'pcm_s16le' ? { ok: true, message: { v: 1, type: 'audio_start', id: m['id'], sampleRate: 16000, format: 'pcm_s16le' } } : bad('bad_field');
    case 'audio_chunk':
      return text(m['id']) && typeof m['seq'] === 'number' && Number.isInteger(m['seq']) && m['seq'] >= 0 && typeof m['data'] === 'string' && m['data'].length > 0 && BASE64.test(m['data'])
        ? { ok: true, message: { v: 1, type: 'audio_chunk', id: m['id'], seq: m['seq'], data: m['data'] } }
        : bad('bad_field');
    case 'audio_end':
      return text(m['id']) ? { ok: true, message: { v: 1, type: 'audio_end', id: m['id'] } } : bad('bad_field');
    case 'ping':
      return typeof m['t'] === 'number' && Number.isFinite(m['t']) ? { ok: true, message: { v: 1, type: 'ping', t: m['t'] } } : bad('bad_field');
    default:
      return bad('bad_type');
  }
}

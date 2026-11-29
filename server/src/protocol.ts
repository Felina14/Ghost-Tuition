import type { ClientMessage, CoachSkinId, SpeechLanguage, VoiceEvent } from '../../skeleton/voice/events';
import { MAX_FIELD_CHARS, MAX_MESSAGE_BYTES, MAX_NOT_VISIBLE_PARTS, RECAP_LABEL_MAX_CHARS, RECAP_MAX_LABELS, RECAP_SPEAK_MAX_UNITS } from './limits';

export type ProtocolErrorCode = 'too_large' | 'bad_json' | 'bad_version' | 'bad_type' | 'bad_field';

export type ParseResult =
  | { readonly ok: true; readonly message: ClientMessage }
  | { readonly ok: false; readonly code: ProtocolErrorCode; /** The connection should be closed, not just told. */ readonly fatal: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, min = 1): v is string => typeof v === 'string' && v.length >= min && v.length <= MAX_FIELD_CHARS;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const bad = (code: ProtocolErrorCode, fatal = false): ParseResult => ({ ok: false, code, fatal });

const SPEECH_LANGUAGES: readonly SpeechLanguage[] = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'];

/** `coach` is required on every Voice_Event (Req 10.14). */
function coachOf(v: unknown): CoachSkinId | null {
  return v === 'bones' || v === 'ghost' ? v : null;
}

/** A list of item labels for the recap: at most RECAP_MAX_LABELS entries, each 1 to RECAP_LABEL_MAX_CHARS characters (code points) and not blank. May be empty. */
function labelList(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > RECAP_MAX_LABELS) return null;
  const out: string[] = [];
  for (const l of v) {
    if (typeof l !== 'string' || l.trim().length === 0 || [...l].length > RECAP_LABEL_MAX_CHARS) return null;
    out.push(l);
  }
  return out;
}

function voiceEvent(e: unknown): VoiceEvent | null {
  if (!isObj(e)) return null;
  const coach = coachOf(e['coach']);
  if (coach === null) return null;
  switch (e['type']) {
    case 'lesson-start':
      return text(e['lessonId']) && text(e['item']) ? { type: 'lesson-start', coach, lessonId: e['lessonId'], item: e['item'] } : null;
    case 'mistake':
      return text(e['item']) && text(e['code']) && text(e['bodyPart']) && text(e['expected']) && text(e['actual']) && text(e['hint'])
        ? { type: 'mistake', coach, item: e['item'], code: e['code'], bodyPart: e['bodyPart'], expected: e['expected'], actual: e['actual'], hint: e['hint'] }
        : null;
    case 'success':
      return text(e['item']) && typeof e['streak'] === 'number' && Number.isInteger(e['streak']) && e['streak'] >= 0 && e['streak'] <= 1_000_000
        ? { type: 'success', coach, item: e['item'], streak: e['streak'] }
        : null;
    case 'question':
      return text(e['item']) && text(e['text']) ? { type: 'question', coach, item: e['item'], text: e['text'] } : null;
    case 'prompt':
      // A line of only spaces says nothing, so it is not accepted (the client never sends one).
      return text(e['item']) && text(e['text']) && e['text'].trim().length > 0 ? { type: 'prompt', coach, item: e['item'], text: e['text'] } : null;
    case 'not-visible': {
      const parts = e['bodyParts'];
      return text(e['item']) && Array.isArray(parts) && parts.length >= 1 && parts.length <= MAX_NOT_VISIBLE_PARTS && parts.every((p) => text(p))
        ? { type: 'not-visible', coach, item: e['item'], bodyParts: parts.map((p: string) => p) }
        : null;
    }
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
    case 'audio_start': {
      // `purpose` is required (Req 7.1). An `answer` needs a valid language (Req 7.3); a `question` goes to Nova Sonic, which has no language setting, so any language is dropped.
      const purpose = m['purpose'];
      if (purpose !== 'question' && purpose !== 'answer') return bad('bad_field');
      const language = SPEECH_LANGUAGES.find((l) => l === m['language']);
      if (purpose === 'answer' && language === undefined) return bad('bad_field');
      if (purpose === 'question' && m['language'] !== undefined && language === undefined) return bad('bad_field');
      return text(m['id']) && m['sampleRate'] === 16000 && m['format'] === 'pcm_s16le'
        ? { ok: true, message: { v: 1, type: 'audio_start', id: m['id'], sampleRate: 16000, format: 'pcm_s16le', purpose, ...(purpose === 'answer' && language !== undefined ? { language } : {}) } }
        : bad('bad_field');
    }
    case 'recap_request': {
      const coach = coachOf(m['coach']);
      const style = m['style'] === 'rhyme' || m['style'] === 'story' ? m['style'] : null;
      const language = SPEECH_LANGUAGES.find((l) => l === m['language']);
      const learned = labelList(m['learned']);
      const practise = labelList(m['practise']);
      return text(m['id']) && coach !== null && style !== null && language !== undefined && learned !== null && practise !== null
        ? { ok: true, message: { v: 1, type: 'recap_request', id: m['id'], coach, style, language, learned, practise } }
        : bad('bad_field');
    }
    case 'recap_speak': {
      // The text to read aloud: not blank, and short enough for the wire. The relay cuts it to MAX_RECAP_CHARS characters.
      const coach = coachOf(m['coach']);
      const t = m['text'];
      return text(m['id']) && coach !== null && typeof t === 'string' && t.trim().length > 0 && t.length <= RECAP_SPEAK_MAX_UNITS
        ? { ok: true, message: { v: 1, type: 'recap_speak', id: m['id'], coach, text: t } }
        : bad('bad_field');
    }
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

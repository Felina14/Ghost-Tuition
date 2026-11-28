import type { LessonEffect } from '../lesson/engine';
import type { ClientMessage, VoiceEvent } from './events';

/** Shown before the browser asks for microphone permission (Req 20.10). */
export const MIC_EXPLANATION =
  'Bones would like to use your microphone so you can ask questions out loud. Your voice is only sent while you hold the talk button. You can type your question instead.';

export function lessonStartEvent(lessonId: string, item: string): VoiceEvent {
  return { type: 'lesson-start', lessonId, item };
}

/** Builds a Voice_Event from a lesson engine effect. Effects that Bones does not speak about give undefined. */
export function eventFromEffect(effect: LessonEffect): VoiceEvent | undefined {
  switch (effect.type) {
    case 'mistake': {
      const m = effect.mistake;
      return { type: 'mistake', item: effect.item, code: m.code, bodyPart: m.bodyPart, expected: m.expected, actual: m.actual, hint: m.hint };
    }
    case 'success':
      return { type: 'success', item: effect.item, streak: effect.streak };
    default:
      return undefined;
  }
}

/** A question from a text box or a voice transcript. Works with no microphone permission (Req 20.9). */
export function questionEvent(item: string, text: string): VoiceEvent | undefined {
  const trimmed = text.trim();
  return trimmed.length === 0 ? undefined : { type: 'question', item, text: trimmed };
}

export function voiceEventMessage(id: string, event: VoiceEvent): ClientMessage {
  return { v: 1, type: 'voice_event', id, event };
}

export function helloMessage(clientId: string): ClientMessage {
  return { v: 1, type: 'hello', clientId };
}

export function pingMessage(t: number): ClientMessage {
  return { v: 1, type: 'ping', t };
}

export function audioStartMessage(id: string): ClientMessage {
  return { v: 1, type: 'audio_start', id, sampleRate: 16000, format: 'pcm_s16le' };
}

export function audioChunkMessage(id: string, seq: number, data: string): ClientMessage {
  return { v: 1, type: 'audio_chunk', id, seq, data };
}

export function audioEndMessage(id: string): ClientMessage {
  return { v: 1, type: 'audio_end', id };
}

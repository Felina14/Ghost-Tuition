import { MAX_UNSEEN_FEATURES } from '../constants';
import { micExplanation } from '../coach/text';
import type { LessonEffect } from '../lesson/engine';
import type { UnseenFeature } from '../types/judging';
import type { AudioPurpose, ClientMessage, CoachSkinId, SpeechLanguage, VoiceEvent } from './events';

/** Shown before the browser asks for microphone permission (Req 20.10). */
export const MIC_EXPLANATION = micExplanation('Bones');

/** `coach` is filled from the manifest by the lesson runtime (task 15.2); `bones` until then. */
export function lessonStartEvent(lessonId: string, item: string, coach: CoachSkinId = 'bones'): VoiceEvent {
  return { type: 'lesson-start', coach, lessonId, item };
}

/** Builds a Voice_Event from a lesson engine effect. Effects that Bones does not speak about give undefined. */
export function eventFromEffect(effect: LessonEffect, coach: CoachSkinId = 'bones'): VoiceEvent | undefined {
  switch (effect.type) {
    case 'mistake': {
      const m = effect.mistake;
      return { type: 'mistake', coach, item: effect.item, code: m.code, bodyPart: m.bodyPart, expected: m.expected, actual: m.actual, hint: m.hint };
    }
    case 'success':
      return { type: 'success', coach, item: effect.item, streak: effect.streak };
    default:
      return undefined;
  }
}

/**
 * The "could not see" event for the features a checker could not see. Not a mistake. Body parts are unique and at most
 * MAX_UNSEEN_FEATURES; with none, there is nothing to say and the result is undefined.
 */
export function notVisibleEvent(item: string, unseen: readonly UnseenFeature[], coach: CoachSkinId = 'bones'): VoiceEvent | undefined {
  const bodyParts = [...new Set(unseen.map((u) => u.bodyPart.trim()).filter((b) => b.length > 0))].slice(0, MAX_UNSEEN_FEATURES);
  return bodyParts.length === 0 ? undefined : { type: 'not-visible', coach, item, bodyParts };
}

/** A question from a text box or a voice transcript. Works with no microphone permission (Req 20.9). */
export function questionEvent(item: string, text: string, coach: CoachSkinId = 'bones'): VoiceEvent | undefined {
  const trimmed = text.trim();
  return trimmed.length === 0 ? undefined : { type: 'question', coach, item, text: trimmed };
}

/** The lesson's own line for an item (`Item.prompt`). With no text there is nothing to say and the result is undefined. */
export function promptEvent(item: string, text: string, coach: CoachSkinId = 'bones'): VoiceEvent | undefined {
  const trimmed = text.trim();
  return trimmed.length === 0 ? undefined : { type: 'prompt', coach, item, text: trimmed };
}

export function voiceEventMessage(id: string, event: VoiceEvent): ClientMessage {
  return { v: 1, type: 'voice_event', id, event };
}

/** The request to read the recap text aloud (G3). The text is sent as it is shown; the Relay cuts it to MAX_RECAP_CHARS. */
export function recapSpeakMessage(id: string, coach: CoachSkinId, text: string): ClientMessage {
  return { v: 1, type: 'recap_speak', id, coach, text };
}

export function helloMessage(clientId: string): ClientMessage {
  return { v: 1, type: 'hello', clientId };
}

export function pingMessage(t: number): ClientMessage {
  return { v: 1, type: 'ping', t };
}

/** `purpose` is `question` (Nova Sonic) unless the push-to-talk answer flow of task 14 asks for `answer`, which needs a language. */
export function audioStartMessage(id: string, purpose: AudioPurpose = 'question', language?: SpeechLanguage): ClientMessage {
  return { v: 1, type: 'audio_start', id, sampleRate: 16000, format: 'pcm_s16le', purpose, ...(language !== undefined ? { language } : {}) };
}

export function audioChunkMessage(id: string, seq: number, data: string): ClientMessage {
  return { v: 1, type: 'audio_chunk', id, seq, data };
}

export function audioEndMessage(id: string): ClientMessage {
  return { v: 1, type: 'audio_end', id };
}

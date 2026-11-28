// Type-only. The relay imports this file with `import type`, so it must contain no runtime code.

export type ProtocolVersion = 1;

export type VoiceEvent =
  | { type: 'lesson-start'; lessonId: string; item: string }
  | { type: 'mistake'; item: string; code: string; bodyPart: string; expected: string; actual: string; hint: string }
  | { type: 'success'; item: string; streak: number }
  | { type: 'question'; item: string; text: string };

export type ClientMessage =
  | { v: ProtocolVersion; type: 'hello'; clientId: string }
  | { v: ProtocolVersion; type: 'voice_event'; id: string; event: VoiceEvent }
  | { v: ProtocolVersion; type: 'audio_start'; id: string; sampleRate: 16000; format: 'pcm_s16le' }
  | { v: ProtocolVersion; type: 'audio_chunk'; id: string; seq: number; data: string }
  | { v: ProtocolVersion; type: 'audio_end'; id: string }
  | { v: ProtocolVersion; type: 'ping'; t: number };

export type RelayMessage =
  | { v: ProtocolVersion; type: 'ready'; sessionId: string }
  | { v: ProtocolVersion; type: 'ack'; id: string }
  | { v: ProtocolVersion; type: 'caption'; id: string; utteranceId: string; text: string; final: boolean }
  | {
      v: ProtocolVersion;
      type: 'audio';
      id: string;
      utteranceId: string;
      seq: number;
      format: 'pcm_s16le';
      sampleRate: 24000;
      data: string;
    }
  | { v: ProtocolVersion; type: 'speech_end'; id: string; utteranceId: string }
  | { v: ProtocolVersion; type: 'user_transcript'; id: string; text: string }
  | { v: ProtocolVersion; type: 'unavailable'; reason: string; retryable: boolean }
  | { v: ProtocolVersion; type: 'error'; code: string; message: string; id?: string }
  | { v: ProtocolVersion; type: 'pong'; t: number };

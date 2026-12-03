// Type-only: the relay's protocol types. They lived in skeleton/voice/events.ts until lean-skeleton task 4 removed the voice client; the
// relay goes in task 5. No runtime code.

export type ProtocolVersion = 1;

/** The two coach characters. The relay picks one of two fixed persona lines by this value only. */
export type CoachSkinId = 'bones' | 'ghost';
/** The languages the relay transcribes in. Verified as Amazon Transcribe streaming languages. */
export type SpeechLanguage = 'en-IN' | 'en-US' | 'ta-IN' | 'hi-IN';
/** The creative recap styles. */
export type RecapStyle = 'rhyme' | 'story';
/** What an audio message is for: a question for Nova Sonic, or an answer for Amazon Transcribe. */
export type AudioPurpose = 'question' | 'answer';
/** Which feature an `unavailable` message is about. Absent means `voice`. Only `voice` switches the coach to text-only. */
export type UnavailableScope = 'voice' | 'transcribe' | 'recap';

export type VoiceEvent =
  | { type: 'lesson-start'; coach: CoachSkinId; lessonId: string; item: string }
  | { type: 'mistake'; coach: CoachSkinId; item: string; code: string; bodyPart: string; expected: string; actual: string; hint: string }
  | { type: 'success'; coach: CoachSkinId; item: string; streak: number }
  | { type: 'question'; coach: CoachSkinId; item: string; text: string }
  /** A line the lesson itself has for the learner when an item starts, for example a question the App asks. The coach says it kindly; it never answers it. */
  | { type: 'prompt'; coach: CoachSkinId; item: string; text: string }
  /**
   * The learner's body parts that a checker could not see during an attempt. Not a mistake and not a judgement: the coach only asks the
   * learner to turn slightly or slow down. 1 to 8 names.
   */
  | { type: 'not-visible'; coach: CoachSkinId; item: string; bodyParts: string[] };

export type ClientMessage =
  | { v: ProtocolVersion; type: 'hello'; clientId: string }
  | { v: ProtocolVersion; type: 'voice_event'; id: string; event: VoiceEvent }
  | { v: ProtocolVersion; type: 'audio_start'; id: string; sampleRate: 16000; format: 'pcm_s16le'; purpose: AudioPurpose; language?: SpeechLanguage }
  | { v: ProtocolVersion; type: 'audio_chunk'; id: string; seq: number; data: string }
  | { v: ProtocolVersion; type: 'audio_end'; id: string }
  | { v: ProtocolVersion; type: 'ping'; t: number }
  | {
      v: ProtocolVersion;
      type: 'recap_request';
      id: string;
      coach: CoachSkinId;
      style: RecapStyle;
      language: SpeechLanguage;
      learned: string[];
      practise: string[];
    }
  /**
   * Asks the Relay to read the recap text aloud, in the coach's voice. The text is what is on screen (plain or creative); the Relay cuts it to
   * MAX_RECAP_CHARS, speaks it through the same turn queue as a voice event, and answers with `ack`, `caption`, `audio` and `speech_end` (the same
   * ids), or with `unavailable` scoped to `recap`. One per connection per lesson. Display and speech only: it never reaches any judgement.
   */
  | { v: ProtocolVersion; type: 'recap_speak'; id: string; coach: CoachSkinId; text: string };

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
  | { v: ProtocolVersion; type: 'transcript'; id: string; text: string; language: SpeechLanguage; final: boolean }
  | { v: ProtocolVersion; type: 'recap_text'; id: string; text: string }
  | { v: ProtocolVersion; type: 'unavailable'; reason: string; retryable: boolean; scope?: UnavailableScope; id?: string }
  | { v: ProtocolVersion; type: 'error'; code: string; message: string; id?: string }
  | { v: ProtocolVersion; type: 'pong'; t: number };

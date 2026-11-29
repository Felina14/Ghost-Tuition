// Relay constants. Starting values are tuning points (design.md, "Named constants"). Each has a
// comment saying how it was chosen. Environment-dependent values live in config.ts.

/** Voice events are tiny; microphone chunks of about 100 ms are about 4.3 KB of base64. 16 KB leaves room and bounds the memory used per message. */
export const MAX_MESSAGE_BYTES = 16384;
/** ws closes a connection that sends more than this before our code runs. It is 4x the message limit, so a message that is too large still gets a clear `error` reply first, while memory per message stays small. */
export const WS_MAX_PAYLOAD_BYTES = 4 * MAX_MESSAGE_BYTES;
/** A question or hint is one or two sentences. */
export const MAX_FIELD_CHARS = 500;
/** Above the cooldown-limited client rate (4 types x 2 per 10 s), so honest clients are never rejected. Counts voice events and push-to-talk starts. */
export const MAX_EVENTS_PER_10S = 8;
/** Length of the window for MAX_EVENTS_PER_10S. */
export const EVENT_WINDOW_MS = 10_000;
/** 30 minutes: longer than a practice session, bounded cost. */
export const MAX_SESSION_MS = 1_800_000;
/** Hackathon-scale concurrency cap; adjustable by env. */
export const MAX_CONNECTIONS = 50;
/** Three bad messages from one connection is a pattern, not a slip. The connection is closed on the third. */
export const MAX_VIOLATIONS = 3;
/** Nova 2 Sonic allows 20 concurrent bidirectional streams per account and Region (AWS docs, "Quotas and Limits"). Staying below it leaves room for a second relay or a manual test. */
export const MAX_CONCURRENT_SONIC_STREAMS = 15;
/** Turns waiting behind the one being spoken. More than a few means the learner is clicking faster than Bones can talk, and old feedback is no longer useful. */
export const MAX_QUEUED_TURNS = 3;
/** A spoken turn is two short sentences, a few seconds of audio. A stream still open after 30 s is stuck, so it is cancelled. */
export const SONIC_TURN_TIMEOUT_MS = 30_000;
/** After the learner lets go of the talk button, the transcript should arrive within seconds. */
export const TRANSCRIPTION_TIMEOUT_MS = 10_000;
/** 30 s of 16 kHz mono 16-bit audio is 960,000 bytes: longer than any question, and it bounds what one utterance can cost. */
export const MAX_UTTERANCE_AUDIO_BYTES = 960_000;
/** Detects connections that vanished without closing (a closed laptop, a lost network). */
export const HEARTBEAT_MS = 30_000;
/** Time given to in-flight turns when the service is told to stop. */
export const SHUTDOWN_GRACE_MS = 5_000;

/** Most body-part names in one `not-visible` event. A sign has a handful of features, and the client never sends more than 8 (skeleton MAX_UNSEEN_FEATURES). */
export const MAX_NOT_VISIBLE_PARTS = 8;

// --- Spoken answers (Transcribe streaming) and session recap (Bedrock) ---

/** Time after the push-to-talk limit (MAX_PUSH_TO_TALK_MS on the client) for the last audio chunks to arrive and for Transcribe to return the final result. 2 s covers a slow mobile network without keeping a stream open long. */
export const TRANSCRIBE_GRACE_MS = 2_000;
/** 10 s of 16 kHz mono 16-bit audio is 320,000 bytes: the 8 s push-to-talk limit plus the grace period, and it bounds what one spoken answer can cost. */
export const MAX_ANSWER_AUDIO_BYTES = 320_000;
/** Regions where Amazon Transcribe streaming does not offer ta-IN (AWS docs, "Supported languages"). A Tamil answer from a relay running in one of these gets a clear `unavailable` instead of a failed stream. */
export const TRANSCRIBE_NO_TAMIL_REGIONS: readonly string[] = [
  'af-south-1',
  'ap-northeast-1',
  'ap-southeast-5',
  'ap-southeast-7',
  'cn-northwest-1',
];
/** The recap is at most 400 characters, about 100 tokens in English. 800 leaves room for Tamil and Hindi, which need more tokens per character, and still caps the cost of one reply. */
export const RECAP_MAX_OUTPUT_TOKENS = 800;
/** A little warmer than the default so the recap does not read like a template. Judgement never depends on it. */
export const RECAP_TEMPERATURE = 0.7;
/** Same value as MAX_RECAP_CHARS in skeleton/constants.ts: the relay trims a longer reply, and the client rejects it. A test keeps the two equal. */
export const MAX_RECAP_CHARS = 400;

/** Same values as RECAP_MAX_LABELS, RECAP_LABEL_MAX_CHARS and MAX_PUSH_TO_TALK_MS in skeleton/constants.ts. The relay never imports the skeleton, so a test compares the two files. */
export const RECAP_MAX_LABELS = 20;
export const RECAP_LABEL_MAX_CHARS = 40;
export const MAX_PUSH_TO_TALK_MS = 8_000;

/** Open Amazon Transcribe streams across all connections of one relay. Separate from the Sonic cap because it is a different service with its own account quota. A modest value for a hackathon-scale relay; check the account's Service Quotas value before raising it. */
export const MAX_CONCURRENT_TRANSCRIBE_STREAMS = 15;

/** A recap read aloud is up to MAX_RECAP_CHARS (400) characters, about 70 words: roughly 30 s at a relaxed pace. 60 s is double that, so a slow reading is not cut off, and a stuck stream still ends. (An ordinary spoken turn is two sentences and uses SONIC_TURN_TIMEOUT_MS.) */
export const READ_ALOUD_TURN_TIMEOUT_MS = 60_000;
/** The most UTF-16 units a `recap_speak` text may hold on the wire: twice MAX_RECAP_CHARS, so 400 characters outside the Basic Multilingual Plane (two units each) are accepted. The relay then cuts to MAX_RECAP_CHARS characters. */
export const RECAP_SPEAK_MAX_UNITS = 800;

/** The relay stops waiting for Bedrock 1 s before the client stops waiting (RECAP_TIMEOUT_MS is 8 s there), so a slow call ends with a clear `unavailable` and not with a silent client timeout. */
export const RECAP_CALL_TIMEOUT_MS = 7_000;
/** Simultaneous Bedrock recap calls across all connections of one relay. A recap is a short, rare call (once per lesson per learner), so a small cap bounds cost and quota use. */
export const MAX_CONCURRENT_RECAPS = 10;

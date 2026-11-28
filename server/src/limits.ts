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

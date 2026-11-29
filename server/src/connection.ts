import type { ClientMessage, CoachSkinId, RelayMessage, SpeechLanguage, VoiceEvent } from '../../skeleton/voice/events';
import {
  EVENT_WINDOW_MS,
  MAX_ANSWER_AUDIO_BYTES,
  MAX_EVENTS_PER_10S,
  MAX_PUSH_TO_TALK_MS,
  MAX_QUEUED_TURNS,
  MAX_SESSION_MS,
  MAX_UTTERANCE_AUDIO_BYTES,
  MAX_VIOLATIONS,
  READ_ALOUD_TURN_TIMEOUT_MS,
  RECAP_CALL_TIMEOUT_MS,
  SONIC_TURN_TIMEOUT_MS,
  TRANSCRIBE_GRACE_MS,
  TRANSCRIPTION_TIMEOUT_MS,
} from './limits';
import { parseClientMessage, type ProtocolErrorCode } from './protocol';
import { buildReadAloudTurn, buildUserTurn, cleanReadText, LISTEN_ONLY_PROMPT, readAloudSystemPromptFor, systemPromptFor } from './prompt';
import type { AudioTurn, SonicClient, SonicErrorKind, SonicTurn } from './sonic';
import { generateRecap, recapUnavailableFor, type BedrockClient, type RecapErrorKind } from './recap';
import { joinFinalSegments, languageUnsupportedInRegion, transcribeUnavailableFor, type TranscribeClient, type TranscribeErrorKind, type TranscribeStream } from './transcribe';

/** Log fields are primitives chosen by this module. Event types and ids only: no question text, no audio. */
export type LogFields = Readonly<Record<string, string | number | boolean>>;
export interface Logger {
  info(fields: LogFields): void;
}

export interface TimerApi {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** A shared count of open Sonic streams, so the relay stays below the account quota. */
export interface StreamGate {
  tryAcquire(): boolean;
  release(): void;
}

export function createStreamGate(max: number): StreamGate {
  let open = 0;
  return {
    tryAcquire: () => (open < max ? (open++, true) : false),
    release: () => void (open = Math.max(0, open - 1)),
  };
}

export interface ConnectionDeps {
  readonly send: (message: RelayMessage) => void;
  /** Closes the socket. */
  readonly close: (code: number, reason: string) => void;
  readonly sonic: SonicClient;
  readonly gate: StreamGate;
  readonly timers: TimerApi;
  readonly now: () => number;
  readonly log: Logger;
  readonly newId: () => string;
  /** False when push-to-talk transcription cannot be used; voice questions are then refused and the text box remains. */
  readonly transcriptionEnabled?: boolean;
  /** Amazon Transcribe streaming for spoken answers. Absent means answers are unavailable. */
  readonly transcribe?: TranscribeClient;
  /** Counts open Transcribe streams across connections. Defaults to `gate` when absent. */
  readonly transcribeGate?: StreamGate;
  /** The Region Transcribe runs in, used for the Tamil early exit. */
  readonly transcribeRegion?: string;
  /** Amazon Bedrock for the creative recap. Absent (no model configured) means the recap is unavailable. */
  readonly bedrock?: BedrockClient;
  /** Counts Bedrock recap calls across connections. No cap when absent. */
  readonly recapGate?: StreamGate;
}

export interface Connection {
  /** One text frame from the browser. */
  onMessage(raw: string): void;
  /** A binary frame. The protocol is JSON text only. */
  onBinary(): void;
  /** The socket closed. Cancels everything in flight. */
  onClose(): void;
}

type ViolationCode = ProtocolErrorCode | 'hello_required' | 'bad_state' | 'rate_limited';

const VIOLATION_TEXT: Record<ViolationCode, string> = {
  too_large: 'Message too large',
  bad_json: 'Message is not valid JSON',
  bad_version: 'Unsupported protocol version',
  bad_type: 'Unknown message type',
  bad_field: 'A field is missing or invalid',
  hello_required: 'Send hello first',
  bad_state: 'Message not valid right now',
  rate_limited: 'Too many requests. Please slow down.',
};

/** What the browser is told about a Sonic failure. Generic reasons only: no SDK text, no AWS values. */
function unavailableFor(kind: SonicErrorKind): { reason: string; retryable: boolean } {
  switch (kind) {
    case 'access_denied':
      return { reason: 'voice_not_permitted', retryable: false };
    case 'throttled':
      return { reason: 'voice_busy', retryable: true };
    case 'timeout':
      return { reason: 'voice_timeout', retryable: true };
    case 'unavailable':
    case 'stream_error':
      return { reason: 'voice_unavailable', retryable: true };
  }
}

/**
 * One thing for the coach to say. A `voice` turn phrases a Voice_Event; a `read` turn reads a recap text aloud (its failure is told as a recap
 * failure, not a voice failure, so the coach's voice for the rest of the lesson is left as it is). The prompts are fixed when the turn is made.
 */
interface Turn {
  readonly id: string;
  readonly utteranceId: string;
  readonly kind: 'voice' | 'read';
  readonly coach: CoachSkinId;
  readonly systemPrompt: string;
  readonly userText: string;
  readonly timeoutMs: number;
}

interface ActiveTurn {
  readonly turn: Turn;
  handle: SonicTurn;
  timer: unknown;
}

interface Utterance {
  readonly id: string;
  handle: AudioTurn;
  bytes: number;
  expectedSeq: number;
  timer: unknown;
  ended: boolean;
}

/** One spoken answer: one Transcribe stream, at most one per connection at a time. */
interface Answer {
  readonly id: string;
  readonly language: SpeechLanguage;
  stream: TranscribeStream;
  bytes: number;
  expectedSeq: number;
  timer: unknown;
  /** No more audio is accepted: the learner let go, or the push-to-talk limit plus grace passed. */
  ended: boolean;
  /** Completed segments so far. Their text is never logged. */
  readonly finals: string[];
}

/**
 * One WebSocket connection (design.md, "Relay behaviour"). It validates every message, limits how
 * fast events may arrive, sends `ack` at once, speaks one turn at a time through Sonic, and turns Sonic
 * failures into `unavailable`. It makes no decision about whether a move was right: it only phrases
 * what the event says. It logs event types and ids, never text or audio.
 */
export function createConnection(deps: ConnectionDeps): Connection {
  const { send, sonic, gate, log, timers } = deps;
  let greeted = false;
  let closed = false;
  let violations = 0;
  let eventTimes: number[] = [];
  const queue: Turn[] = [];
  let active: ActiveTurn | null = null;
  let utterance: Utterance | null = null;
  let answer: Answer | null = null;
  /** One recap per connection (the relay has no notion of a lesson). `recap` is the call in flight, if any. */
  let recapRequested = false;
  /** One recap read aloud per connection, like one recap. */
  let recapSpoken = false;
  let recap: { readonly abort: AbortController; timer: unknown } | null = null;
  const transcribeGate = deps.transcribeGate ?? gate;
  let turnCount = 0;
  /** Utterances that ended early. The browser may still send their last chunks and audio_end, which are ignored, not violations. */
  const retired: string[] = [];
  const retire = (id: string): void => {
    retired.push(id);
    if (retired.length > 8) retired.shift();
  };

  const sessionTimer = timers.setTimeout(() => {
    if (closed) return;
    send({ v: 1, type: 'error', code: 'session_expired', message: 'The voice session reached its time limit' });
    shutdown(1000, 'session limit');
  }, MAX_SESSION_MS);

  function shutdown(code: number, reason: string): void {
    if (closed) return;
    closed = true;
    timers.clearTimeout(sessionTimer);
    if (active) {
      timers.clearTimeout(active.timer);
      active.handle.cancel();
      gate.release();
      active = null;
    }
    if (utterance) {
      timers.clearTimeout(utterance.timer);
      utterance.handle.cancel();
      gate.release();
      utterance = null;
    }
    if (answer) {
      timers.clearTimeout(answer.timer);
      answer.stream.cancel();
      transcribeGate.release();
      answer = null;
    }
    if (recap) {
      timers.clearTimeout(recap.timer);
      recap.abort.abort();
      deps.recapGate?.release();
      recap = null;
    }
    queue.length = 0;
    deps.close(code, reason);
  }

  function violation(code: ViolationCode, id?: string): void {
    violations++;
    log.info({ event: 'violation', code, violations });
    send({ v: 1, type: 'error', code, message: VIOLATION_TEXT[code], ...(id !== undefined ? { id } : {}) });
    if (violations >= MAX_VIOLATIONS) shutdown(1008, 'too many violations');
  }

  /** At most MAX_EVENTS_PER_10S voice events and push-to-talk starts in any 10 seconds. */
  function withinRate(): boolean {
    const t = deps.now();
    eventTimes = eventTimes.filter((x) => t - x < EVENT_WINDOW_MS);
    if (eventTimes.length >= MAX_EVENTS_PER_10S) return false;
    eventTimes.push(t);
    return true;
  }

  function failTurn(kind: SonicErrorKind, turn?: Turn): void {
    const { reason, retryable } = unavailableFor(kind);
    log.info({ event: 'sonic_error', kind });
    // A recap that could not be read aloud is a recap failure with its id: the coach's voice is not switched off for it.
    if (turn?.kind === 'read') send({ v: 1, type: 'unavailable', scope: 'recap', reason, retryable, id: turn.id });
    else send({ v: 1, type: 'unavailable', reason, retryable });
    queue.length = 0;
  }

  function endActive(): void {
    if (!active) return;
    timers.clearTimeout(active.timer);
    gate.release();
    active = null;
    pump();
  }

  function pump(): void {
    if (closed || active) return;
    const turn = queue.shift();
    if (!turn) return;
    if (!gate.tryAcquire()) {
      failTurn('throttled', turn);
      return;
    }
    let seq = 0;
    const a: ActiveTurn = { turn, handle: { cancel: () => undefined }, timer: null };
    active = a;
    a.handle = sonic.speak(
      { systemPrompt: turn.systemPrompt, userText: turn.userText },
      {
        onCaption: (text, final) => {
          if (active === a) send({ v: 1, type: 'caption', id: turn.id, utteranceId: turn.utteranceId, text, final });
        },
        onAudio: (data) => {
          if (active === a) send({ v: 1, type: 'audio', id: turn.id, utteranceId: turn.utteranceId, seq: seq++, format: 'pcm_s16le', sampleRate: 24000, data });
        },
        onEnd: () => {
          if (active !== a) return;
          send({ v: 1, type: 'speech_end', id: turn.id, utteranceId: turn.utteranceId });
          endActive();
        },
        onError: (kind) => {
          if (active !== a) return;
          failTurn(kind, turn); // clears the queue first, so ending this turn does not start the next one
          endActive();
        },
      },
    );
    a.timer = timers.setTimeout(() => {
      if (active !== a) return;
      a.handle.cancel();
      failTurn('timeout', turn);
      endActive();
    }, turn.timeoutMs);
    if (active !== a) timers.clearTimeout(a.timer); // the turn already ended inside speak()
  }

  function transcribeUnavailable(id: string, kind: TranscribeErrorKind): void {
    const { reason, retryable } = transcribeUnavailableFor(kind);
    log.info({ event: 'transcribe_error', kind });
    send({ v: 1, type: 'unavailable', scope: 'transcribe', reason, retryable, id });
  }

  function closeAnswer(a: Answer): void {
    if (answer !== a) return;
    timers.clearTimeout(a.timer);
    transcribeGate.release();
    answer = null;
    retire(a.id);
  }

  /** Ends the answer's audio and waits at most TRANSCRIPTION_TIMEOUT_MS for the last results. */
  function endAnswerAudio(a: Answer): void {
    a.ended = true;
    timers.clearTimeout(a.timer);
    a.stream.end();
    a.timer = timers.setTimeout(() => {
      if (answer !== a) return;
      a.stream.cancel();
      closeAnswer(a);
      transcribeUnavailable(a.id, 'timeout');
    }, TRANSCRIPTION_TIMEOUT_MS);
  }

  function recapUnavailable(id: string, kind: RecapErrorKind, retryable?: boolean): void {
    const fixed = recapUnavailableFor(kind);
    log.info({ event: 'recap_error', kind });
    send({ v: 1, type: 'unavailable', scope: 'recap', reason: fixed.reason, retryable: retryable ?? fixed.retryable, id });
  }

  function startRecap(m: Extract<ClientMessage, { type: 'recap_request' }>): void {
    if (!withinRate()) return rateLimited(m.id);
    if (recapRequested) {
      send({ v: 1, type: 'error', code: 'recap_already_requested', message: 'A recap was already requested on this connection', id: m.id });
      return;
    }
    if (deps.bedrock === undefined) return recapUnavailable(m.id, 'unavailable', false); // not configured: asking again will not help
    if (deps.recapGate && !deps.recapGate.tryAcquire()) return recapUnavailable(m.id, 'throttled');
    recapRequested = true;
    log.info({ event: 'recap_request', id: m.id });
    const r = { abort: new AbortController(), timer: null as unknown };
    recap = r;
    const finish = (): boolean => {
      if (recap !== r) return false;
      timers.clearTimeout(r.timer);
      deps.recapGate?.release();
      recap = null;
      return true;
    };
    r.timer = timers.setTimeout(() => {
      if (!finish()) return;
      r.abort.abort();
      recapUnavailable(m.id, 'timeout');
    }, RECAP_CALL_TIMEOUT_MS);
    void generateRecap(deps.bedrock, { style: m.style, language: m.language, coach: m.coach, learned: m.learned, practise: m.practise }, r.abort.signal).then((outcome) => {
      if (!finish()) return;
      if (outcome.ok) send({ v: 1, type: 'recap_text', id: m.id, text: outcome.text });
      else recapUnavailable(m.id, outcome.kind);
    });
  }

  /**
   * Reads a recap text aloud through the same turn queue as a voice event (same ack, caption, audio and speech_end messages, same limits). Only the
   * text and the coach come from the browser; the relay cuts the text to MAX_RECAP_CHARS and puts nothing else in the prompt. It logs the type and the id, never the text.
   */
  function startRecapSpeak(m: Extract<ClientMessage, { type: 'recap_speak' }>): void {
    if (!withinRate()) return rateLimited(m.id);
    if (recapSpoken) {
      send({ v: 1, type: 'error', code: 'recap_already_spoken', message: 'A recap was already read aloud on this connection', id: m.id });
      return;
    }
    if (queue.length >= MAX_QUEUED_TURNS) {
      send({ v: 1, type: 'error', code: 'busy', message: 'The coach is still talking. Please try again in a moment.', id: m.id });
      return;
    }
    const text = cleanReadText(m.text);
    if (text.length === 0) return violation('bad_field', m.id);
    recapSpoken = true;
    send({ v: 1, type: 'ack', id: m.id });
    log.info({ event: 'recap_speak', id: m.id });
    queue.push({ id: m.id, utteranceId: `u${++turnCount}`, kind: 'read', coach: m.coach, systemPrompt: readAloudSystemPromptFor(m.coach), userText: buildReadAloudTurn(text), timeoutMs: READ_ALOUD_TURN_TIMEOUT_MS });
    pump();
  }

  function startAnswer(id: string, language: SpeechLanguage): void {
    if (!withinRate()) return rateLimited(id);
    if (answer || utterance) return violation('bad_state', id);
    // Chunks and the end of a refused answer are ignored, not violations.
    if (deps.transcribe === undefined) {
      retire(id);
      // Not configured: asking again will not help.
      log.info({ event: 'transcribe_error', kind: 'unavailable' });
      send({ v: 1, type: 'unavailable', scope: 'transcribe', reason: 'transcribe_unavailable', retryable: false, id });
      return;
    }
    if (deps.transcribeRegion !== undefined && languageUnsupportedInRegion(language, deps.transcribeRegion)) {
      retire(id);
      return transcribeUnavailable(id, 'unsupported_language');
    }
    if (!transcribeGate.tryAcquire()) {
      retire(id);
      return transcribeUnavailable(id, 'throttled');
    }
    const a: Answer = { id, language, stream: { sendAudio: () => undefined, end: () => undefined, cancel: () => undefined }, bytes: 0, expectedSeq: 0, timer: null, ended: false, finals: [] };
    answer = a;
    a.stream = deps.transcribe.start(
      { language },
      {
        onResult: (text, isPartial) => {
          if (answer !== a) return;
          if (!isPartial) a.finals.push(text);
          // The caption so far: completed segments plus the segment still being recognised.
          send({ v: 1, type: 'transcript', id, text: joinFinalSegments(isPartial ? [...a.finals, text] : a.finals), language, final: false });
        },
        onEnd: () => {
          if (answer !== a) return;
          const text = joinFinalSegments(a.finals);
          closeAnswer(a);
          send({ v: 1, type: 'transcript', id, text, language, final: true });
        },
        onError: (kind) => {
          if (answer !== a) return;
          closeAnswer(a);
          transcribeUnavailable(id, kind);
        },
      },
    );
    // The learner may never let go: the stream ends after the push-to-talk limit plus a grace period.
    if (answer === a) {
      a.timer = timers.setTimeout(() => {
        if (answer === a && !a.ended) endAnswerAudio(a);
      }, MAX_PUSH_TO_TALK_MS + TRANSCRIBE_GRACE_MS);
    }
    log.info({ event: 'audio_start', id });
  }

  function rateLimited(id: string): void {
    violation('rate_limited', id);
  }

  function startUtterance(id: string): void {
    if (deps.transcriptionEnabled === false) {
      send({ v: 1, type: 'error', code: 'voice_questions_unavailable', message: 'Voice questions are not available. Please type your question.', id });
      return;
    }
    if (utterance) return violation('bad_state', id);
    if (!withinRate()) return rateLimited(id);
    if (!gate.tryAcquire()) {
      send({ v: 1, type: 'error', code: 'busy', message: 'The voice service is busy', id });
      return;
    }
    const u: Utterance = { id, handle: { sendAudio: () => undefined, end: () => undefined, cancel: () => undefined }, bytes: 0, expectedSeq: 0, timer: null, ended: false };
    utterance = u;
    const finish = (): void => {
      if (utterance !== u) return;
      timers.clearTimeout(u.timer);
      gate.release();
      utterance = null;
      retire(u.id);
    };
    u.handle = sonic.transcribe(
      { systemPrompt: LISTEN_ONLY_PROMPT },
      {
        // Only the transcript goes back. Sonic's own spoken reply to this audio is never forwarded.
        onTranscript: (text) => {
          if (utterance !== u) return;
          finish();
          send({ v: 1, type: 'user_transcript', id, text });
        },
        onError: (kind) => {
          if (utterance !== u) return;
          finish();
          log.info({ event: 'sonic_error', kind });
          send({ v: 1, type: 'error', code: 'transcription_failed', message: 'Could not understand the audio. Please type your question.', id });
        },
      },
    );
    // A stream that never answers is cancelled.
    u.timer = timers.setTimeout(() => {
      if (utterance !== u) return;
      u.handle.cancel();
      finish();
      send({ v: 1, type: 'error', code: 'transcription_failed', message: 'Could not understand the audio. Please type your question.', id });
    }, SONIC_TURN_TIMEOUT_MS + TRANSCRIPTION_TIMEOUT_MS);
    log.info({ event: 'audio_start', id });
  }

  return {
    onBinary() {
      violation('bad_type');
    },

    onClose() {
      shutdown(1000, 'client closed');
    },

    onMessage(raw) {
      if (closed) return;
      const parsed = parseClientMessage(raw);
      if (!parsed.ok) {
        violation(parsed.code);
        if (parsed.fatal) shutdown(1009, 'message too large');
        return;
      }
      const m = parsed.message;
      if (!greeted && m.type !== 'hello') return violation('hello_required');
      switch (m.type) {
        case 'hello':
          if (greeted) return violation('bad_state');
          greeted = true;
          log.info({ event: 'hello' });
          send({ v: 1, type: 'ready', sessionId: deps.newId() });
          return;

        case 'ping':
          send({ v: 1, type: 'pong', t: m.t });
          return;

        case 'voice_event': {
          if (!withinRate()) return rateLimited(m.id);
          if (queue.length >= MAX_QUEUED_TURNS) {
            send({ v: 1, type: 'error', code: 'busy', message: 'Bones is still talking. Please try again in a moment.', id: m.id });
            return;
          }
          // Accepted: tell the browser at once, before Sonic has said anything.
          send({ v: 1, type: 'ack', id: m.id });
          log.info({ event: 'voice_event', type: m.event.type, id: m.id });
          queue.push({ id: m.id, utteranceId: `u${++turnCount}`, kind: 'voice', coach: m.event.coach, systemPrompt: systemPromptFor(m.event.coach), userText: buildUserTurn(m.event), timeoutMs: SONIC_TURN_TIMEOUT_MS });
          pump();
          return;
        }

        case 'recap_speak':
          startRecapSpeak(m);
          return;

        case 'audio_start':
          if (m.purpose === 'answer') {
            // An answer never goes to the Sonic question path. The parser guarantees a valid language.
            if (m.language === undefined) return violation('bad_field', m.id);
            startAnswer(m.id, m.language);
            return;
          }
          startUtterance(m.id);
          return;

        case 'recap_request':
          startRecap(m);
          return;

        case 'audio_chunk': {
          if (answer && answer.id === m.id) {
            const a = answer;
            if (a.ended) return; // late chunks after the end are dropped quietly
            if (m.seq !== a.expectedSeq) return violation('bad_state', m.id);
            a.expectedSeq++;
            a.bytes += Math.floor((m.data.length * 3) / 4);
            if (a.bytes > MAX_ANSWER_AUDIO_BYTES) {
              a.stream.cancel();
              closeAnswer(a);
              send({ v: 1, type: 'unavailable', scope: 'transcribe', reason: 'transcribe_audio_too_long', retryable: true, id: m.id });
              return;
            }
            a.stream.sendAudio(m.data);
            return;
          }
          if (!utterance && retired.includes(m.id)) return;
          if (!utterance || utterance.id !== m.id || utterance.ended) return violation('bad_state', m.id);
          if (m.seq !== utterance.expectedSeq) return violation('bad_state', m.id);
          utterance.expectedSeq++;
          utterance.bytes += Math.floor((m.data.length * 3) / 4);
          if (utterance.bytes > MAX_UTTERANCE_AUDIO_BYTES) {
            const u = utterance;
            timers.clearTimeout(u.timer);
            u.handle.cancel();
            gate.release();
            utterance = null;
            retire(u.id);
            send({ v: 1, type: 'error', code: 'audio_too_long', message: 'That recording is too long. Please ask a shorter question.', id: m.id });
            return;
          }
          utterance.handle.sendAudio(m.data);
          return;
        }

        case 'audio_end':
          if (answer && answer.id === m.id) {
            if (answer.ended) return;
            endAnswerAudio(answer);
            log.info({ event: 'audio_end', id: m.id });
            return;
          }
          if (!utterance && retired.includes(m.id)) return;
          if (!utterance || utterance.id !== m.id || utterance.ended) return violation('bad_state', m.id);
          utterance.ended = true;
          utterance.handle.end();
          log.info({ event: 'audio_end', id: m.id });
          return;
      }
    },
  };
}

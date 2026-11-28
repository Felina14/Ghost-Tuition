import { StartStreamTranscriptionCommand, TranscribeStreamingClient, type AudioStream } from '@aws-sdk/client-transcribe-streaming';
import type { SpeechLanguage } from '../../skeleton/voice/events';
import { TRANSCRIBE_NO_TAMIL_REGIONS } from './limits';

// ---- What the rest of the relay sees ---------------------------------------------------------

/** Why Transcribe could not be used. Never carries SDK text: it goes no further than this value. */
export type TranscribeErrorKind = 'access_denied' | 'throttled' | 'unsupported_language' | 'unavailable' | 'stream_error' | 'timeout';

export interface TranscribeHandlers {
  /** One result. `isPartial` false means that segment is complete. Text is never judged here. */
  onResult(text: string, isPartial: boolean): void;
  /** The service finished all results (after `end()`). */
  onEnd(): void;
  onError(kind: TranscribeErrorKind): void;
}

export interface TranscribeStream {
  /** One base64 chunk of 16 kHz mono 16-bit microphone audio. */
  sendAudio(base64: string): void;
  /** No more audio: the stream returns its last results and ends. */
  end(): void;
  /** Stops the stream and releases it. Safe to call twice. */
  cancel(): void;
}

/** One stream per answer. Tests replace this with a fake. */
export interface TranscribeClient {
  start(request: { readonly language: SpeechLanguage }, handlers: TranscribeHandlers): TranscribeStream;
}

/** The fixed reason codes the browser sees. No SDK text, no AWS values. */
export function transcribeUnavailableFor(kind: TranscribeErrorKind): { reason: string; retryable: boolean } {
  switch (kind) {
    case 'access_denied':
      return { reason: 'transcribe_not_permitted', retryable: false };
    case 'throttled':
      return { reason: 'transcribe_busy', retryable: true };
    case 'unsupported_language':
      return { reason: 'transcribe_language_unsupported', retryable: false };
    case 'timeout':
      return { reason: 'transcribe_timeout', retryable: true };
    case 'unavailable':
    case 'stream_error':
      return { reason: 'transcribe_unavailable', retryable: true };
  }
}

/** True when streaming in this language is not offered in the Region (only Tamil has a known gap). */
export function languageUnsupportedInRegion(language: SpeechLanguage, region: string): boolean {
  return language === 'ta-IN' && TRANSCRIBE_NO_TAMIL_REGIONS.includes(region);
}

/** Joins the completed segments with one space. Blank segments are skipped. */
export function joinFinalSegments(segments: readonly string[]): string {
  return segments.map((s) => s.trim()).filter((s) => s.length > 0).join(' ');
}

/** Maps an SDK error to a kind by its name only. The message is never read. */
export function classifyTranscribeError(error: unknown): TranscribeErrorKind {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
  switch (name) {
    case 'AccessDeniedException':
    case 'UnrecognizedClientException':
    case 'ExpiredTokenException':
    case 'CredentialsProviderError':
      return 'access_denied';
    case 'LimitExceededException':
    case 'ThrottlingException':
      return 'throttled';
    case 'BadRequestException':
      return 'unsupported_language';
    case 'ServiceUnavailableException':
    case 'InternalFailureException':
      return 'unavailable';
    default:
      return 'stream_error';
  }
}

// ---- The AWS client --------------------------------------------------------------------------

export interface AwsTranscribeConfig {
  readonly region: string;
}

/**
 * Amazon Transcribe streaming (StartStreamTranscription). The language is the one the learner
 * chose: no automatic language identification. Credentials come from the SDK's default chain.
 */
export function createAwsTranscribeClient(config: AwsTranscribeConfig): TranscribeClient {
  const client = new TranscribeStreamingClient({ region: config.region });
  return {
    start(request, handlers) {
      const abort = new AbortController();
      const queue: Uint8Array[] = [];
      let closed = false;
      let cancelled = false;
      let wake: (() => void) | null = null;
      const poke = (): void => {
        const w = wake;
        wake = null;
        w?.();
      };
      async function* audio(): AsyncGenerator<AudioStream> {
        for (;;) {
          const chunk = queue.shift();
          if (chunk) yield { AudioEvent: { AudioChunk: chunk } };
          else if (closed) return;
          else await new Promise<void>((resolve) => void (wake = resolve));
        }
      }
      const run = async (): Promise<void> => {
        const response = await client.send(
          new StartStreamTranscriptionCommand({ LanguageCode: request.language, MediaSampleRateHertz: 16000, MediaEncoding: 'pcm', AudioStream: audio() }),
          { abortSignal: abort.signal },
        );
        for await (const event of response.TranscriptResultStream ?? []) {
          if (cancelled) return;
          for (const result of event.TranscriptEvent?.Transcript?.Results ?? []) {
            handlers.onResult(result.Alternatives?.[0]?.Transcript ?? '', result.IsPartial === true);
          }
        }
        if (!cancelled) handlers.onEnd();
      };
      run().catch((error: unknown) => {
        if (!cancelled) handlers.onError(classifyTranscribeError(error));
      });
      return {
        sendAudio(base64) {
          if (closed || cancelled) return;
          queue.push(Buffer.from(base64, 'base64'));
          poke();
        },
        end() {
          closed = true;
          poke();
        },
        cancel() {
          if (cancelled) return;
          cancelled = true;
          closed = true;
          abort.abort();
          poke();
        },
      };
    },
  };
}

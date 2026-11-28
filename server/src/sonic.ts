import { randomUUID } from 'node:crypto';
import { NodeHttp2Handler } from '@smithy/node-http-handler';
import { BedrockRuntimeClient, InvokeModelWithBidirectionalStreamCommand, type InvokeModelWithBidirectionalStreamInput } from '@aws-sdk/client-bedrock-runtime';

// ---- What the rest of the relay sees ---------------------------------------------------------

/** Why Sonic could not be used. Never carries SDK text: it goes no further than this value. */
export type SonicErrorKind = 'access_denied' | 'throttled' | 'unavailable' | 'timeout' | 'stream_error';

export interface SpeakHandlers {
  /** The caption so far for this turn (cumulative), `final` once the model has finished the transcript of what it said. */
  onCaption(text: string, final: boolean): void;
  /** One base64 chunk of 24 kHz mono 16-bit speech. */
  onAudio(base64: string): void;
  onEnd(): void;
  onError(kind: SonicErrorKind): void;
}

export interface TranscribeHandlers {
  onTranscript(text: string): void;
  onError(kind: SonicErrorKind): void;
}

export interface SonicTurn {
  /** Stops the turn and releases the stream. Safe to call twice. */
  cancel(): void;
}

export interface AudioTurn extends SonicTurn {
  /** One base64 chunk of 16 kHz mono 16-bit microphone audio. */
  sendAudio(base64: string): void;
  /** The learner let go of the talk button. */
  end(): void;
}

/** One short stream per turn. Tests replace this with a fake. */
export interface SonicClient {
  speak(request: { readonly systemPrompt: string; readonly userText: string }, handlers: SpeakHandlers): SonicTurn;
  transcribe(request: { readonly systemPrompt: string }, handlers: TranscribeHandlers): AudioTurn;
}

// ---- Event construction (Nova Sonic input events, AWS docs "Handling input events") ----------

type JsonEvent = Record<string, unknown>;
const ev = (name: string, body: JsonEvent): JsonEvent => ({ event: { [name]: body } });

export interface PromptConfig {
  readonly promptName: string;
  readonly voiceId: string;
}

export const sessionStart = (): JsonEvent => ev('sessionStart', { inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.7 } });

export const promptStart = (c: PromptConfig): JsonEvent =>
  ev('promptStart', {
    promptName: c.promptName,
    textOutputConfiguration: { mediaType: 'text/plain' },
    audioOutputConfiguration: { mediaType: 'audio/lpcm', sampleRateHertz: 24000, sampleSizeBits: 16, channelCount: 1, voiceId: c.voiceId, encoding: 'base64', audioType: 'SPEECH' },
  });

/** contentStart, textInput and contentEnd for one text block. `interactive` is true for a turn the model should answer. */
export function textBlock(promptName: string, role: 'SYSTEM' | 'USER', content: string, interactive: boolean): JsonEvent[] {
  const contentName = randomUUID();
  return [
    ev('contentStart', { promptName, contentName, type: 'TEXT', interactive, role, textInputConfiguration: { mediaType: 'text/plain' } }),
    ev('textInput', { promptName, contentName, content }),
    ev('contentEnd', { promptName, contentName }),
  ];
}

export const audioStart = (promptName: string, contentName: string): JsonEvent =>
  ev('contentStart', {
    promptName, contentName, type: 'AUDIO', interactive: true, role: 'USER',
    audioInputConfiguration: { mediaType: 'audio/lpcm', sampleRateHertz: 16000, sampleSizeBits: 16, channelCount: 1, audioType: 'SPEECH', encoding: 'base64' },
  });
export const audioInput = (promptName: string, contentName: string, base64: string): JsonEvent => ev('audioInput', { promptName, contentName, content: base64 });
export const contentEnd = (promptName: string, contentName: string): JsonEvent => ev('contentEnd', { promptName, contentName });
export const promptEnd = (promptName: string): JsonEvent => ev('promptEnd', { promptName });
export const sessionEnd = (): JsonEvent => ev('sessionEnd', {});

// ---- Output parsing (Nova Sonic output events, AWS docs "Handling output events") ------------

interface Block {
  readonly type: string;
  readonly role: string;
  readonly stage: string;
}

function joinText(so: string, chunk: string): string {
  if (so.length === 0) return chunk;
  return /^[\s.,!?;:)]/.test(chunk) ? so + chunk : `${so} ${chunk}`;
}

/**
 * Turns Sonic's output events into captions, audio and a transcript. Text with stage SPECULATIVE
 * is what the model plans to say and becomes the growing caption. The FINAL assistant text is what
 * was actually spoken and replaces it. Text with role USER is the transcript of the learner's speech.
 */
export function createOutputParser(handlers: { onCaption?(t: string, final: boolean): void; onAudio?(b64: string): void; onTranscript?(t: string): void; onTurnEnd?(): void }): { feed(json: string): void } {
  const blocks = new Map<string, Block>();
  let planned = '';
  let spoken = '';
  let userText = '';
  let finalSent = false;

  return {
    feed(json) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        return;
      }
      const event = (parsed as { event?: Record<string, Record<string, unknown> | undefined> } | null)?.event;
      if (!event) return;
      const start = event['contentStart'];
      if (start) {
        let stage = '';
        try {
          const extra = typeof start['additionalModelFields'] === 'string' ? (JSON.parse(start['additionalModelFields']) as { generationStage?: string }) : {};
          stage = extra.generationStage ?? '';
        } catch {
          stage = '';
        }
        blocks.set(String(start['contentId']), { type: String(start['type']), role: String(start['role']), stage });
        return;
      }
      const textOut = event['textOutput'];
      if (textOut) {
        const b = blocks.get(String(textOut['contentId']));
        const content = typeof textOut['content'] === 'string' ? textOut['content'] : '';
        if (!b || content.length === 0) return;
        if (b.role === 'USER') userText = joinText(userText, content);
        else if (b.stage === 'FINAL') spoken = joinText(spoken, content);
        else {
          planned = joinText(planned, content);
          handlers.onCaption?.(planned, false);
        }
        return;
      }
      const audio = event['audioOutput'];
      if (audio) {
        if (typeof audio['content'] === 'string' && audio['content'].length > 0) handlers.onAudio?.(audio['content']);
        return;
      }
      const end = event['contentEnd'];
      if (end) {
        const b = blocks.get(String(end['contentId']));
        blocks.delete(String(end['contentId']));
        if (!b) return;
        if (b.role === 'USER' && b.type === 'TEXT') {
          if (userText.length > 0) handlers.onTranscript?.(userText);
          userText = '';
        } else if (b.role === 'ASSISTANT' && b.type === 'TEXT' && b.stage === 'FINAL' && spoken.length > 0) {
          handlers.onCaption?.(spoken, true);
          finalSent = true;
        }
        return;
      }
      if (event['completionEnd']) {
        if (!finalSent && planned.length > 0) handlers.onCaption?.(planned, true);
        finalSent = false;
        planned = '';
        spoken = '';
        handlers.onTurnEnd?.();
      }
    },
  };
}

// ---- Error mapping ---------------------------------------------------------------------------

const BY_NAME: Record<string, SonicErrorKind> = {
  AccessDeniedException: 'access_denied',
  UnrecognizedClientException: 'access_denied',
  CredentialsProviderError: 'access_denied',
  ThrottlingException: 'throttled',
  ServiceQuotaExceededException: 'throttled',
  ModelTimeoutException: 'timeout',
  ServiceUnavailableException: 'unavailable',
  InternalServerException: 'unavailable',
  ModelNotReadyException: 'unavailable',
  ValidationException: 'stream_error',
  ModelStreamErrorException: 'stream_error',
  ModelErrorException: 'stream_error',
};

/** Maps an SDK error, or an exception member of the output stream, to a kind. Only the name is read, never the message. */
export function mapSonicError(error: unknown): SonicErrorKind {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
  return BY_NAME[name] ?? 'stream_error';
}

const STREAM_EXCEPTIONS: Record<string, SonicErrorKind> = {
  internalServerException: 'unavailable',
  modelStreamErrorException: 'stream_error',
  validationException: 'stream_error',
  throttlingException: 'throttled',
  modelTimeoutException: 'timeout',
  serviceUnavailableException: 'unavailable',
};

// ---- The Bedrock adapter ---------------------------------------------------------------------

export interface BedrockSonicConfig {
  readonly region: string;
  readonly modelId: string;
  readonly voiceId: string;
}

/** An async queue that feeds the request body of the bidirectional stream. */
function createInputQueue(): { push(e: JsonEvent): void; close(): void; iterable: AsyncIterable<InvokeModelWithBidirectionalStreamInput> } {
  const encoder = new TextEncoder();
  const pending: InvokeModelWithBidirectionalStreamInput[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  async function* gen(): AsyncGenerator<InvokeModelWithBidirectionalStreamInput> {
    for (;;) {
      const next = pending.shift();
      if (next) yield next;
      else if (closed) return;
      else await new Promise<void>((r) => (wake = r));
    }
  }
  return {
    push(e) {
      if (closed) return;
      pending.push({ chunk: { bytes: encoder.encode(JSON.stringify(e)) } });
      wake?.();
    },
    close() {
      closed = true;
      wake?.();
    },
    iterable: gen(),
  };
}

/**
 * Talks to Amazon Nova Sonic through InvokeModelWithBidirectionalStream. AWS credentials come from
 * the SDK's default chain: the App Runner instance role in the cloud, the developer's own profile
 * locally. Each turn uses its own short stream, so the 8 minute connection limit never applies and
 * no stream has to idle.
 */
export function createBedrockSonicClient(config: BedrockSonicConfig): SonicClient {
  const client = new BedrockRuntimeClient({
    region: config.region,
    requestHandler: new NodeHttp2Handler({ requestTimeout: 300_000, sessionTimeout: 300_000, disableConcurrentStreams: false, maxConcurrentStreams: 20 }),
  });

  function run(open: (q: ReturnType<typeof createInputQueue>, promptName: string) => void, parser: ReturnType<typeof createOutputParser>, onError: (k: SonicErrorKind) => void, onDone: () => void) {
    const queue = createInputQueue();
    const promptName = randomUUID();
    let cancelled = false;
    open(queue, promptName);
    const finish = (): void => {
      if (cancelled) return;
      cancelled = true;
      queue.push(promptEnd(promptName));
      queue.push(sessionEnd());
      queue.close();
    };
    void (async () => {
      try {
        const response = await client.send(new InvokeModelWithBidirectionalStreamCommand({ modelId: config.modelId, body: queue.iterable }));
        if (!response.body) throw Object.assign(new Error('no body'), { name: 'ModelStreamErrorException' });
        const decoder = new TextDecoder();
        for await (const part of response.body) {
          if (cancelled) break;
          if (part.chunk?.bytes) {
            parser.feed(decoder.decode(part.chunk.bytes));
            continue;
          }
          const key = Object.keys(part).find((k) => k in STREAM_EXCEPTIONS && (part as unknown as Record<string, unknown>)[k] !== undefined);
          if (key) {
            if (!cancelled) onError(STREAM_EXCEPTIONS[key] as SonicErrorKind);
            cancelled = true;
            queue.close();
            break;
          }
        }
      } catch (error) {
        if (!cancelled) onError(mapSonicError(error));
        cancelled = true;
        queue.close();
      } finally {
        onDone();
      }
    })();
    return { promptName, queue, finish, isCancelled: () => cancelled };
  }

  return {
    speak(request, handlers) {
      let ended = false;
      const parser = createOutputParser({
        onCaption: handlers.onCaption,
        onAudio: handlers.onAudio,
        onTurnEnd: () => {
          if (ended) return;
          ended = true;
          handle.finish();
          handlers.onEnd();
        },
      });
      const handle = run(
        (q, promptName) => {
          q.push(sessionStart());
          q.push(promptStart({ promptName, voiceId: config.voiceId }));
          for (const e of textBlock(promptName, 'SYSTEM', request.systemPrompt, false)) q.push(e);
          for (const e of textBlock(promptName, 'USER', request.userText, true)) q.push(e);
        },
        parser,
        handlers.onError,
        () => undefined,
      );
      return { cancel: () => handle.finish() };
    },

    transcribe(request, handlers) {
      const audioName = randomUUID();
      let delivered = false;
      const parser = createOutputParser({
        onTranscript: (t) => {
          if (delivered) return;
          delivered = true;
          handle.finish(); // the spoken reply is dropped: the stream is closed as soon as the transcript is in
          handlers.onTranscript(t);
        },
      });
      const handle = run(
        (q, promptName) => {
          q.push(sessionStart());
          q.push(promptStart({ promptName, voiceId: config.voiceId }));
          for (const e of textBlock(promptName, 'SYSTEM', request.systemPrompt, false)) q.push(e);
          q.push(audioStart(promptName, audioName));
        },
        parser,
        handlers.onError,
        () => undefined,
      );
      return {
        sendAudio: (b64) => {
          if (!handle.isCancelled()) handle.queue.push(audioInput(handle.promptName, audioName, b64));
        },
        end: () => {
          if (!handle.isCancelled()) handle.queue.push(contentEnd(handle.promptName, audioName));
        },
        cancel: () => handle.finish(),
      };
    },
  };
}

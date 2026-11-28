import { MIC_CHUNK_MS, MIC_SAMPLE_RATE } from '../constants';
import { audioChunkMessage, audioEndMessage, audioStartMessage } from './builders';
import { bytesToBase64, float32ToPcm16le } from './audio';
import type { ClientMessage } from './events';

/**
 * Streaming box-filter downsampler. Feeding the input in pieces gives the same output as feeding it
 * at once, so the size of the audio callbacks does not matter. Input at or below the output rate is
 * passed through sample by sample.
 */
export interface Downsampler {
  push(samples: Float32Array): Float32Array;
}

export function createDownsampler(inRate: number, outRate: number = MIC_SAMPLE_RATE): Downsampler {
  const ratio = inRate > outRate ? inRate / outRate : 1;
  let consumed = 0;
  let next = ratio;
  let sum = 0;
  let n = 0;
  return {
    push(samples) {
      const out: number[] = [];
      for (const x of samples) {
        sum += x;
        n++;
        consumed++;
        if (consumed >= next - 1e-9) {
          out.push(sum / n);
          sum = 0;
          n = 0;
          next += ratio;
        }
      }
      return Float32Array.from(out);
    },
  };
}

/** Collects 16 kHz samples into chunks of `samplesPerChunk` and encodes them as little-endian PCM16. */
export interface Chunker {
  push(samples: Float32Array): Uint8Array[];
  /** The last partial chunk, or none. */
  flush(): Uint8Array[];
}

export function createChunker(samplesPerChunk: number = (MIC_SAMPLE_RATE * MIC_CHUNK_MS) / 1000): Chunker {
  let pending: number[] = [];
  return {
    push(samples) {
      const out: Uint8Array[] = [];
      for (const x of samples) {
        pending.push(x);
        if (pending.length === samplesPerChunk) {
          out.push(float32ToPcm16le(Float32Array.from(pending)));
          pending = [];
        }
      }
      return out;
    },
    flush() {
      if (pending.length === 0) return [];
      const rest = float32ToPcm16le(Float32Array.from(pending));
      pending = [];
      return [rest];
    },
  };
}

/** The AudioWorklet that forwards microphone samples to the page. It is loaded from a Blob URL. */
export const MIC_WORKLET_SOURCE = `
class BonesMicProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length > 0) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor('bones-mic', BonesMicProcessor);
`;

export interface MicSession {
  close(): void;
}

/** Opens the microphone and reports raw samples with their sample rate. Tests supply a fake. */
export interface MicCapture {
  open(onSamples: (samples: Float32Array, sampleRate: number) => void): Promise<MicSession>;
}

export type MicAvailability = 'unknown' | 'granted' | 'denied' | 'unsupported';

export interface PushToTalk {
  availability(): MicAvailability;
  /** The talk control was pressed. Opens the microphone (the browser may ask), then streams until `release`. */
  press(): Promise<void>;
  /** The talk control was released. Sends what is left, ends the utterance and turns the microphone off. */
  release(): void;
  dispose(): void;
}

export interface PushToTalkDeps {
  readonly capture: MicCapture;
  readonly send: (message: ClientMessage) => boolean;
  readonly newId: () => string;
  /** Called when availability changes, so the UI can say why talking is unavailable. */
  readonly onAvailability?: (a: MicAvailability) => void;
}

/**
 * Push-to-talk capture (Req 20.4, 20.9, 20.10). Nothing is captured or sent unless the talk control
 * is held. The microphone is opened on press and closed on release, so the browser's recording
 * indicator is only on while the learner is talking. If the microphone cannot be used, questions
 * still work through the text box.
 */
export function createPushToTalk(deps: PushToTalkDeps): PushToTalk {
  let availability: MicAvailability = 'unknown';
  let held = false;
  let opening = false;
  let session: MicSession | null = null;
  let utterance: { id: string; seq: number; down: Downsampler | null; rate: number; chunker: Chunker } | null = null;

  const setAvailability = (a: MicAvailability): void => {
    if (a === availability) return;
    availability = a;
    deps.onAvailability?.(a);
  };

  const emit = (u: NonNullable<typeof utterance>, chunks: Uint8Array[]): void => {
    for (const c of chunks) deps.send(audioChunkMessage(u.id, u.seq++, bytesToBase64(c)));
  };

  function finish(): void {
    const u = utterance;
    utterance = null;
    session?.close();
    session = null;
    if (!u) return;
    emit(u, u.chunker.flush());
    deps.send(audioEndMessage(u.id));
  }

  return {
    availability: () => availability,
    async press() {
      if (held || opening || availability === 'denied' || availability === 'unsupported') return;
      held = true;
      opening = true;
      const u = { id: deps.newId(), seq: 0, down: null as Downsampler | null, rate: 0, chunker: createChunker() };
      try {
        const opened = await deps.capture.open((samples, rate) => {
          if (!held || utterance !== u) return;
          if (!u.down || u.rate !== rate) {
            u.down = createDownsampler(rate);
            u.rate = rate;
          }
          emit(u, u.chunker.push(u.down.push(samples)));
        });
        setAvailability('granted');
        if (!held) {
          opened.close(); // released before the microphone finished opening: send nothing
          return;
        }
        session = opened;
        utterance = u;
        deps.send(audioStartMessage(u.id));
      } catch (error) {
        held = false;
        const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
        setAvailability(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unsupported');
      } finally {
        opening = false;
      }
    },
    release() {
      if (!held) return;
      held = false;
      finish();
    },
    dispose() {
      held = false;
      finish();
    },
  };
}

interface MicWindow {
  readonly navigator: Pick<Navigator, 'mediaDevices'>;
  readonly AudioContext: typeof AudioContext;
  readonly URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  readonly Blob: typeof Blob;
}

/** The real microphone: getUserMedia, an AudioContext and the `bones-mic` AudioWorklet. */
export function createBrowserMicCapture(win: MicWindow): MicCapture {
  return {
    async open(onSamples) {
      const devices = win.navigator.mediaDevices;
      if (!devices?.getUserMedia) throw Object.assign(new Error('Microphone API unavailable'), { name: 'NotSupportedError' });
      const stream = await devices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false });
      const stopTracks = (): void => stream.getTracks().forEach((t) => t.stop());
      try {
        const ctx = new win.AudioContext();
        const url = win.URL.createObjectURL(new win.Blob([MIC_WORKLET_SOURCE], { type: 'application/javascript' }));
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          win.URL.revokeObjectURL(url);
        }
        const source = ctx.createMediaStreamSource(stream);
        // No outputs: the microphone is never played back, so there is no echo.
        const node = new AudioWorkletNode(ctx, 'bones-mic', { numberOfInputs: 1, numberOfOutputs: 0 });
        node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data, ctx.sampleRate);
        source.connect(node);
        return {
          close() {
            node.port.onmessage = null;
            source.disconnect();
            node.disconnect();
            stopTracks();
            void ctx.close();
          },
        };
      } catch (error) {
        stopTracks();
        throw error;
      }
    },
  };
}

// ---- The talk control and the microphone explanation (Req 20.9, 20.10, 27.1) -------------------

export const MIC_UNAVAILABLE_NOTE = 'The microphone is not available, so please type your question instead.';

export interface TalkControl {
  destroy(): void;
}

/**
 * The "Hold to talk" button. Before the first use it shows the explanation of why the microphone is
 * needed, with its own button, and only then asks the browser. The button works with the mouse,
 * touch and the keyboard (hold Space or Enter). If the microphone is denied or missing, the button
 * says so and the text question box (always present) remains the way to ask.
 */
export function renderTalkControl(doc: Document, root: HTMLElement, ptt: PushToTalk, explanation: string): TalkControl {
  const wrap = doc.createElement('div');
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Hold to talk';
  const explain = doc.createElement('div');
  explain.hidden = true;
  const text = doc.createElement('p');
  text.textContent = explanation;
  const allow = doc.createElement('button');
  allow.type = 'button';
  allow.textContent = 'Allow microphone';
  const notNow = doc.createElement('button');
  notNow.type = 'button';
  notNow.textContent = 'Not now';
  explain.append(text, allow, notNow);
  explain.setAttribute('role', 'group');
  explain.setAttribute('aria-label', 'Why Bones needs the microphone');
  const note = doc.createElement('p');
  note.setAttribute('role', 'status');
  wrap.append(button, explain, note);
  root.append(wrap);

  let explained = false;
  let holding = false;

  const refresh = (): void => {
    const a = ptt.availability();
    const off = a === 'denied' || a === 'unsupported';
    button.setAttribute('aria-disabled', String(off));
    button.setAttribute('aria-pressed', String(holding));
    note.textContent = off ? MIC_UNAVAILABLE_NOTE : holding ? 'Listening… let go when you are done.' : '';
  };
  const press = (): void => {
    if (button.getAttribute('aria-disabled') === 'true' || holding) return;
    if (!explained) {
      explain.hidden = false;
      allow.focus();
      return;
    }
    holding = true;
    refresh();
    void ptt.press().then(refresh);
  };
  const release = (): void => {
    if (!holding) return;
    holding = false;
    ptt.release();
    refresh();
  };

  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    press();
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointerleave', release);
  button.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      press();
    }
  });
  button.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') release();
  });
  button.addEventListener('blur', release);
  allow.addEventListener('click', () => {
    explained = true;
    explain.hidden = true;
    note.textContent = 'Now hold the talk button to ask a question.';
    button.focus();
  });
  notNow.addEventListener('click', () => {
    explain.hidden = true;
    note.textContent = 'You can type your question instead.';
    button.focus();
  });
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && !explain.hidden) {
      explain.hidden = true;
      button.focus();
    }
  };
  doc.addEventListener('keydown', onEscape);
  refresh();
  return {
    destroy() {
      release();
      doc.removeEventListener('keydown', onEscape);
      wrap.remove();
    },
  };
}

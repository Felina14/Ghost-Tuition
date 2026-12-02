// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAND_INDEX_TIP } from '../constants';
import type { GateState } from '../gate/gate';
import type { Landmark, LandmarkFrame, RequiredPartName } from '../types/frame';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { SOCKET_OPEN } from '../voice/client';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// Task 15.3: the lesson screen with fake sources and generic fixture Checkers. No camera, no microphone, no network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'answer', expected: 'x', actual: 'y', hint: 'try again' } };

const items = (...targets: string[]): Item[] => targets.map((expected, i) => ({ id: `i${i}`, label: expected, pass: { consecutiveCorrect: 1 }, target: { expected } }));
const base = (over: Partial<LessonManifest>): LessonManifest => ({ id: 'app', title: 'App', description: 'd', order: 0, landmarkers: [], supportLevels: ['s'], items: items('cat', 'dog'), levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });

/** A stroke Checker: correct when the attempt has one or more strokes, wrong otherwise. */
const strokeChecker = (calls: unknown[]): Checker<never, 'stroke'> => ({ check: (input) => (calls.push(input), input.strokes.length >= 1 ? { status: 'correct' } : MISTAKE) });
/** A transcript Checker: correct when the text equals the item's expected word, uncertain when empty. */
const wordChecker = (calls: unknown[]): Checker<never, 'transcript'> => ({
  check: (input, target) => {
    calls.push(input);
    if (input.text.length === 0) return { status: 'uncertain' };
    return input.text === (target as { expected: string }).expected ? { status: 'correct' } : MISTAKE;
  },
});

// ---- Fakes: a window, a WebSocket relay and a microphone -----------------------------------------------

class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeWS.all.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {}
  open(): void {
    this.readyState = SOCKET_OPEN;
    this.onopen?.();
    this.receive({ v: 1, type: 'ready', sessionId: 's' });
  }
  receive(m: unknown): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

class FakeNode {
  static all: FakeNode[] = [];
  port: { onmessage: ((e: { data: Float32Array }) => void) | null } = { onmessage: null };
  constructor() {
    FakeNode.all.push(this);
  }
  disconnect(): void {}
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  FakeWS.all = [];
  FakeNode.all = [];
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fakeWindow() {
  const stream = { getTracks: () => [{ stop: () => undefined }] };
  class FakeContext {
    sampleRate = 48000;
    audioWorklet = { addModule: async () => undefined };
    createMediaStreamSource() {
      return { connect: () => undefined, disconnect: () => undefined };
    }
    async close() {}
  }
  return {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    WebSocket: FakeWS,
    AudioContext: FakeContext,
    crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() },
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
}

interface Opts {
  readonly manifest: LessonManifest;
  readonly registration?: Partial<AppRegistration>;
  readonly relay?: boolean;
  readonly gate?: () => GateState;
}
function mount(o: Opts) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  let now = 0;
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => now }, recordings: {}, relayUrl: o.relay ? 'wss://relay.test/voice' : null });
  let sessions = 0;
  const ctx: LessonMountContext = {
    app: { id: o.manifest.id, title: o.manifest.title, description: 'd', manifest: o.manifest, path: `/apps/${o.manifest.id}/lesson.json` },
    registration: (o.registration ?? {}) as AppRegistration,
    camera: false,
    container,
    gateState: o.gate ?? (() => ACTIVE),
    newSession: () => void sessions++,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const ws = (): FakeWS | undefined => FakeWS.all[0];
  const itemLine = (): string => container.querySelector('.bones-item-line')?.textContent ?? '';
  const by = (text: string): HTMLButtonElement => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
  const endAndRead = (): string => {
    by('End lesson and see recap').click();
    return container.querySelector('.bones-recap-text')?.textContent ?? '';
  };
  return { m, container, ws, itemLine, by, endAndRead, advance: (ms: number) => void (now += ms), sessions: () => sessions };
}

// ---- Touch and typed answers: a cameraless App ------------------------------------------------------------

function pointer(el: HTMLElement, type: string, x: number, y: number, t: number): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  for (const [k, v] of Object.entries({ pointerId: 1, isPrimary: true, clientX: x, clientY: y, timeStamp: t })) Object.defineProperty(e, k, { value: v, configurable: true });
  el.dispatchEvent(e);
}
function drawLine(canvas: HTMLElement, from: number, to: number, y = 100, bump = 20): void {
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (canvas as HTMLCanvasElement).setPointerCapture = () => undefined;
  pointer(canvas, 'pointerdown', from, y, 1);
  pointer(canvas, 'pointermove', (from + to) / 2, y + bump, 2);
  pointer(canvas, 'pointerup', to, y, 3);
}

describe('a touch-only cameraless App (15.3)', () => {
  const manifest = base({ id: 'touch-app', inputs: ['touch'] });

  it('mounts the Touch_Canvas, the writing controls and the typed answer, and nothing for the air pen or the answer microphone', () => {
    const t = mount({ manifest, registration: { strokeChecker: { checker: strokeChecker([]) as never, targetFor: (i) => i.target } } });
    expect(t.container.querySelector('canvas.bones-touch-canvas')).not.toBeNull();
    expect(['Done', 'Undo last stroke', 'Clear'].every((b) => t.by(b) !== undefined)).toBe(true);
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect(t.container.querySelector('[aria-label="Air pen"]')).toBeNull();
    expect(t.container.querySelector('[aria-label="Speak your answer"]')).toBeNull();
    expect(FakeWS.all).toHaveLength(0); // no relay configured: no socket at all
  });

  it('drawing and pressing Done is judged by the stroke Checker, and the lesson moves to the next item', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: { strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } } });
    expect(t.itemLine()).toBe('Now practising: cat');
    drawLine(t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement, 40, 340);
    t.by('Done').click();
    expect(calls).toHaveLength(1);
    expect(t.itemLine()).toBe('Now practising: dog');
  });

  it('a scribble that is too small gets "Please write a bit bigger", no Checker call, and the writing is kept', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: { strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } } });
    drawLine(t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement, 100, 103, 100, 0); // 3 pixels on a 400 pixel canvas
    t.by('Done').click();
    expect(calls).toEqual([]);
    expect(t.container.textContent).toContain('Please write a bit bigger');
    expect(t.itemLine()).toBe('Now practising: cat');
    t.by('Clear').click();
    expect(t.container.textContent).toContain('Now practising: cat');
  });

  it('Clear and Undo-last-stroke are not shown to an App with an Interpreter and no stroke Checker', () => {
    const interpreter = { eventTypes: ['x'], initial: () => 0, step: (s: number) => ({ state: s, events: [] }), inProgress: () => false, resetGesture: (s: number) => s, committed: () => null };
    const t = mount({ manifest, registration: { interpreter: interpreter as never } });
    expect(t.by('Clear').hidden).toBe(true);
    expect(t.by('Undo last stroke').hidden).toBe(true);
    expect(t.by('Done').hidden).toBe(false);
  });

  it('typed answers are judged by the transcript Checker: wrong is a mistake, right passes, and an empty box is not delivered', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: { transcriptChecker: { checker: wordChecker(calls) as never, targetFor: (i) => i.target } } });
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    const form = input.closest('form') as HTMLFormElement;
    const submit = (text: string): void => {
      input.value = text;
      form.requestSubmit();
    };
    submit('   ');
    expect(calls).toEqual([]);
    submit('dog');
    expect(calls).toHaveLength(1);
    expect(t.itemLine()).toBe('Now practising: cat'); // a mistake does not move on
    submit('cat');
    expect(t.itemLine()).toBe('Now practising: dog');
    expect((calls[1] as { source: string }).source).toBe('typed');
  });

  it('while the gate is not Active nothing is judged and the typed text stays in the box', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, gate: () => PAUSED, registration: { transcriptChecker: { checker: wordChecker(calls) as never, targetFor: (i) => i.target } } });
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(calls).toEqual([]);
    expect(input.value).toBe('cat');
  });

  it('the Touch_Canvas stops working when the gate stops being Active and starts again when it is', () => {
    let gate = ACTIVE;
    const calls: unknown[] = [];
    const t = mount({ manifest, gate: () => gate, registration: { strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } } });
    const canvas = t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement;
    gate = PAUSED;
    t.m.sink.onGateEffect({ type: 'pause' }, PAUSED);
    drawLine(canvas, 40, 340);
    t.by('Done').click();
    expect(calls).toEqual([]);
    expect(t.container.textContent).toContain('Paused');
    gate = ACTIVE;
    t.m.sink.onGateEffect({ type: 'resume' }, ACTIVE);
    drawLine(canvas, 40, 340);
    t.by('Done').click();
    expect(calls).toHaveLength(1);
  });

  it('writing for one item is not carried over to the next', () => {
    const calls: { strokes: unknown[] }[] = [];
    const t = mount({ manifest, registration: { strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } } });
    const canvas = t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement;
    drawLine(canvas, 40, 340);
    t.by('Done').click(); // item 1 passed
    drawLine(canvas, 40, 340);
    drawLine(canvas, 60, 300, 200);
    t.by('Done').click();
    expect(calls).toHaveLength(2);
    expect(calls[0]!.strokes).toHaveLength(1);
    expect(calls[1]!.strokes).toHaveLength(2);
  });
});

// ---- The air pen ---------------------------------------------------------------------------------------------

const lm = (x: number, y: number): Landmark => ({ x, y, z: 0, visibility: 1 });
const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((k) => [k, { detected: true, confidence: 1 }])) as LandmarkFrame['parts'];
/** A right hand whose index fingertip is at (x, 0.3); wrist and middle-finger base far enough apart to normalise. */
const handFrame = (t: number, x: number): LandmarkFrame => ({
  t, aspect: 1, confidence: 1, lowConfidence: false, parts,
  hands: { right: Array.from({ length: 21 }, (_, i) => (i === HAND_INDEX_TIP ? lm(x, 0.3) : i === 0 ? lm(0.5, 0.6) : i === 9 ? lm(0.5, 0.45) : lm(0.5, 0.5))) },
});
const key = (type: 'keydown' | 'keyup', k: string): void => void document.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

describe('an air-pen App (15.3)', () => {
  const manifest = base({ id: 'air-app', landmarkers: ['hands'], normalisation: 'hand', inputs: ['air'], penHand: 'right' });
  const reg = (calls: unknown[]): Partial<AppRegistration> => ({ strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } });

  it('mounts the pen control and the writing controls, and no Touch_Canvas', () => {
    const t = mount({ manifest, registration: reg([]) });
    expect(t.container.querySelector('[aria-label="Air pen"]')).not.toBeNull();
    expect(t.by('Done')).toBeDefined();
    expect(t.container.querySelector('canvas.bones-touch-canvas')).toBeNull();
  });

  it('holding P while the fingertip moves writes a stroke, and Done judges it with the stroke Checker', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: reg(calls) });
    key('keydown', 'p');
    [0.9, 0.7, 0.5, 0.3].forEach((x, i) => t.m.sink.onRawFrame(handFrame(i * 50, x)));
    key('keyup', 'p');
    expect(t.itemLine()).toBe('Now practising: cat');
    t.by('Done').click();
    expect(calls).toHaveLength(1);
    expect(t.itemLine()).toBe('Now practising: dog');
  });

  it('frames while the pen is up draw nothing, so Done has nothing to judge', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: reg(calls) });
    [0.9, 0.5].forEach((x, i) => t.m.sink.onRawFrame(handFrame(i, x)));
    t.by('Done').click();
    expect(calls).toEqual([]);
    expect(t.container.textContent).toContain('Please write a bit bigger');
  });

  it('a pause discards the stroke in progress, and nothing is delivered for it', () => {
    let gate = ACTIVE;
    const calls: unknown[] = [];
    const t = mount({ manifest, gate: () => gate, registration: reg(calls) });
    key('keydown', 'p');
    [0.9, 0.7].forEach((x, i) => t.m.sink.onRawFrame(handFrame(i, x)));
    gate = PAUSED;
    t.m.sink.onGateEffect({ type: 'pause' }, PAUSED);
    key('keyup', 'p');
    gate = ACTIVE;
    t.m.sink.onGateEffect({ type: 'resume' }, ACTIVE);
    t.by('Done').click();
    expect(calls).toEqual([]);
  });

  it('the P key is not passed on to an Interpreter\'s key input when the App declares the air pen', () => {
    const seen: string[] = [];
    const interpreter = { eventTypes: ['x'], initial: () => 0, step: (s: number, i: { kind: string; key?: string }) => (i.kind === 'key' && seen.push(i.key ?? ''), { state: s, events: [] }), inProgress: () => false, resetGesture: (s: number) => s, committed: () => null };
    mount({ manifest, registration: { interpreter: interpreter as never } });
    key('keydown', 'p');
    key('keyup', 'p');
    key('keydown', 'q');
    expect(seen).toEqual(['q']);
  });
});

// ---- Voice: an answer microphone, with and without a relay -----------------------------------------------------

describe('a voice App (15.3)', () => {
  const manifest = base({ id: 'voice-app', inputs: ['voice'], speechLanguages: ['ta-IN', 'en-IN'] });
  const reg = (calls: unknown[]): Partial<AppRegistration> => ({ transcriptChecker: { checker: wordChecker(calls) as never, targetFor: (i) => i.target } });
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  it('shows the answer microphone with the App\'s languages and the typed answer, and no touch or pen controls', () => {
    const t = mount({ manifest, registration: reg([]), relay: true });
    const group = t.container.querySelector('[aria-label="Speak your answer"]') as HTMLElement;
    expect([...group.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Tamil (ta-IN)', 'English (India) (en-IN)']);
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    expect(t.container.querySelector('canvas.bones-touch-canvas')).toBeNull();
    expect(t.container.querySelector('[aria-label="Air pen"]')).toBeNull();
  });

  /** Presses the answer microphone through its explanation, speaks, lets go, and has the relay answer. */
  async function speak(t: ReturnType<typeof mount>, relayText: string): Promise<{ id: string }> {
    const group = t.container.querySelector('[aria-label="Speak your answer"]') as HTMLElement;
    const talk = [...group.querySelectorAll('button')].find((b) => b.textContent?.includes('Hold to talk')) as HTMLButtonElement;
    talk.click(); // the explanation first
    ([...group.querySelectorAll('button')].find((b) => b.textContent === 'Allow microphone') as HTMLButtonElement).click();
    talk.click();
    await settle();
    FakeNode.all.at(-1)!.port.onmessage?.({ data: new Float32Array(4800).fill(0.2) });
    talk.click(); // stop
    const start = t.ws()!.sent.find((m) => m['type'] === 'audio_start')!;
    t.ws()!.receive({ v: 1, type: 'transcript', id: start['id'], text: relayText, language: 'ta-IN', final: false });
    t.ws()!.receive({ v: 1, type: 'transcript', id: start['id'], text: relayText, language: 'ta-IN', final: true });
    return { id: start['id'] as string };
  }

  it('speaking sends audio_start with purpose "answer" and the chosen language, and the final transcript is judged by the transcript Checker', async () => {
    const calls: { text: string; language: string; source: string }[] = [];
    const t = mount({ manifest, registration: reg(calls), relay: true });
    t.ws()!.open();
    await speak(t, 'cat');
    const types = t.ws()!.sent.map((m) => m['type']);
    expect(types).toContain('audio_start');
    expect(types).toContain('audio_chunk');
    expect(types.filter((x) => String(x).startsWith('audio')).at(-1)).toBe('audio_end'); // the coach's own voice events may follow
    expect(t.ws()!.sent.find((m) => m['type'] === 'audio_start')).toMatchObject({ purpose: 'answer', language: 'ta-IN', sampleRate: 16000 });
    expect(calls).toEqual([{ text: 'cat', language: 'ta-IN', source: 'speech', timestamp: expect.any(Number) }]);
    expect(t.itemLine()).toBe('Now practising: dog');
    expect(t.container.querySelector('.bones-caption-hearing')).toBeNull(); // the preview is gone after the final
  });

  it('the live preview "Hearing: …" appears in the captions while the answer is being heard', async () => {
    const t = mount({ manifest, registration: reg([]), relay: true });
    t.ws()!.open();
    const group = t.container.querySelector('[aria-label="Speak your answer"]') as HTMLElement;
    const talk = [...group.querySelectorAll('button')].find((b) => b.textContent?.includes('Hold to talk')) as HTMLButtonElement;
    talk.click();
    ([...group.querySelectorAll('button')].find((b) => b.textContent === 'Allow microphone') as HTMLButtonElement).click();
    talk.click();
    await settle();
    const id = t.ws()!.sent.find((m) => m['type'] === 'audio_start')!['id'];
    t.ws()!.receive({ v: 1, type: 'transcript', id, text: 'ca', language: 'ta-IN', final: false });
    expect(t.container.querySelector('.bones-caption-hearing')?.textContent).toBe('Hearing: ca');
  });

  it('a Transcribe failure keeps the lesson running and the Voice_Coach in voice mode, and typing still works', async () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: reg(calls), relay: true });
    t.ws()!.open();
    const group = t.container.querySelector('[aria-label="Speak your answer"]') as HTMLElement;
    const talk = [...group.querySelectorAll('button')].find((b) => b.textContent?.includes('Hold to talk')) as HTMLButtonElement;
    talk.click();
    ([...group.querySelectorAll('button')].find((b) => b.textContent === 'Allow microphone') as HTMLButtonElement).click();
    talk.click();
    await settle();
    const id = t.ws()!.sent.find((m) => m['type'] === 'audio_start')!['id'];
    t.ws()!.receive({ v: 1, type: 'unavailable', reason: 'region', retryable: false, scope: 'transcribe', id });
    expect(group.textContent).toContain('type your answer');
    // The coach is still in voice mode: it keeps sending its own events over the socket.
    const before = t.ws()!.sent.length;
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(calls).toHaveLength(1);
    expect(t.itemLine()).toBe('Now practising: dog');
    expect(t.ws()!.sent.length).toBeGreaterThan(before); // the success voice event went out: voice mode is intact
    expect(t.ws()!.sent.some((m) => m['type'] === 'voice_event')).toBe(true);
  });

  it('with no relay, speaking fails with a message that points to typing, and the typed answer is judged the same way', async () => {
    const calls: unknown[] = [];
    const t = mount({ manifest, registration: reg(calls), relay: false });
    const group = t.container.querySelector('[aria-label="Speak your answer"]') as HTMLElement;
    const talk = [...group.querySelectorAll('button')].find((b) => b.textContent?.includes('Hold to talk')) as HTMLButtonElement;
    talk.click();
    ([...group.querySelectorAll('button')].find((b) => b.textContent === 'Allow microphone') as HTMLButtonElement).click();
    talk.click();
    await settle();
    expect(group.textContent).toContain('type your answer');
    expect(calls).toEqual([]);
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(calls).toHaveLength(1);
    expect(t.itemLine()).toBe('Now practising: dog');
  });
});

// ---- Judging does not depend on the relay -------------------------------------------------------------------

describe('judging is unchanged when the relay is absent (15.3)', () => {
  const manifest = base({ id: 'same-app', inputs: ['touch', 'voice'], speechLanguages: ['en-IN'], items: items('cat', 'dog', 'cow'), levels: [{ id: 'L', items: ['i0', 'i1', 'i2'] }] });
  const answers = ['dog', 'cat', 'cow', 'oops', 'dog', ''];

  function run(relay: boolean): { recap: string; calls: unknown[]; item: string } {
    const calls: unknown[] = [];
    const t = mount({ manifest, relay, registration: { transcriptChecker: { checker: wordChecker(calls) as never, targetFor: (i) => i.target }, strokeChecker: { checker: strokeChecker(calls) as never, targetFor: (i) => i.target } } });
    if (relay) t.ws()!.open();
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    for (const a of answers) {
      input.value = a;
      (input.closest('form') as HTMLFormElement).requestSubmit();
    }
    drawLine(t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement, 40, 340);
    t.by('Done').click();
    return { recap: t.endAndRead(), calls, item: t.itemLine() };
  }

  it('the same answers give the same results, calls and recap with a relay and without one', () => {
    const without = run(false);
    const withRelay = run(true);
    expect(withRelay.calls).toEqual(without.calls);
    expect(withRelay.item).toBe(without.item);
    expect(withRelay.recap).toBe(without.recap);
    expect(without.calls.length).toBeGreaterThan(3);
  });
});

// ---- 15.2: the coach reaches the Avatar and the Voice_Coach ------------------------------------------------------

describe('the manifest coach reaches the Avatar and the Voice_Coach (15.2)', () => {
  it('a ghost App is labelled "Ghost" everywhere and its voice events carry coach "ghost"', () => {
    const manifest = base({ id: 'ghost-app', inputs: ['touch'], coach: 'ghost' });
    const t = mount({ manifest, relay: true, registration: { transcriptChecker: { checker: wordChecker([]) as never, targetFor: (i) => i.target } } });
    t.ws()!.open();
    // visual-design 5.3: the coach and the learner now have a canvas each, in their own panels.
    expect(t.container.querySelector('canvas.bones-demo-canvas')?.getAttribute('aria-label')).toBe('Ghost showing the movement');
    expect(t.container.querySelector('canvas.bones-learner-canvas')?.getAttribute('aria-label')).toBe('Your skeleton as the camera sees it');
    expect(t.container.querySelector('[aria-label="Ghost updates"]')).not.toBeNull();
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    const events = t.ws()!.sent.filter((m) => m['type'] === 'voice_event').map((m) => (m['event'] as { coach: string }).coach);
    expect(events.length).toBeGreaterThan(0);
    expect(new Set(events)).toEqual(new Set(['ghost']));
    // The lesson itself never says Bones for a ghost coach. The Top_Bar keeps the product name for screen readers only.
    for (const part of t.container.querySelectorAll('main, footer')) expect(part.textContent).not.toContain('Bones');
    expect(t.container.querySelector('header')?.textContent?.replace(/Bones/, '')).not.toContain('Bones');
  });

  it('an App without a coach field uses Bones', () => {
    const t = mount({ manifest: base({ id: 'plain-app', inputs: ['touch'] }), relay: true, registration: { transcriptChecker: { checker: wordChecker([]) as never, targetFor: (i) => i.target } } });
    t.ws()!.open();
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(t.container.querySelector('canvas.bones-demo-canvas')?.getAttribute('aria-label')).toBe('Bones showing the movement');
    const events = t.ws()!.sent.filter((m) => m['type'] === 'voice_event').map((m) => (m['event'] as { coach: string }).coach);
    expect(new Set(events)).toEqual(new Set(['bones']));
  });
});

// ---- Unmount ------------------------------------------------------------------------------------------------------

describe('unmount', () => {
  it('removes every input control and listener', () => {
    const manifest = base({ id: 'all-app', landmarkers: ['hands'], normalisation: 'hand', inputs: ['touch', 'air', 'voice'], speechLanguages: ['en-IN'] });
    const t = mount({ manifest, relay: true, registration: { strokeChecker: { checker: strokeChecker([]) as never, targetFor: (i) => i.target } } });
    expect(t.container.querySelector('[aria-label="Air pen"]')).not.toBeNull();
    t.m.unmount();
    mounts = mounts.filter((x) => x !== t.m);
    expect(t.container.querySelector('.bones-lesson')).toBeNull();
    key('keydown', 'p'); // the pen key no longer does anything and must not throw
    key('keydown', 't');
  });
});

// first-run-fixes task 2.6 (clause 3.6): while the relay is connected (Voice mode) the relay captions reach the bottom bubble as before, and nothing else
// is added to the demonstration panel. Passes today and must pass after task 5, which adds the prominent bubble only for text-only mode.
describe('first-run-fixes preservation: voice mode', () => {
  it('shows the relay caption in the bottom bubble and keeps the large demonstration-panel bubble hidden', () => {
    const t = mount({ manifest: base({ id: 'voice-app', inputs: ['touch'] }), relay: true });
    t.ws()!.open();
    t.ws()!.receive({ v: 1, type: 'caption', id: 'e1', text: 'Nice work, say it again', utteranceId: 'u1', final: true });
    expect(t.container.querySelector('.bones-bubble:not(.bones-bubble--large) .bones-bubble-text')?.textContent).toContain('Nice work, say it again');
    expect(t.container.querySelector<HTMLElement>('.bones-demo-panel .bones-bubble--large')?.hidden ?? true).toBe(true); // it is in the page but not shown while the coach speaks
  });
});

// first-run-fixes P-F16 (task 5.5): the large instruction bubble in the demonstration panel follows voice availability.
describe('first-run-fixes: the instruction bubble follows the voice', () => {
  const withPrompt = (): LessonManifest => base({ id: 'voice-bubble', inputs: ['touch'], items: [{ id: 'i0', label: 'cat', prompt: 'Say the word cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } }], levels: [{ id: 'L', items: ['i0'] }] });
  const big = (t: ReturnType<typeof mount>): HTMLElement => t.container.querySelector('.bones-demo-panel .bones-bubble--large') as HTMLElement;
  const voiceControl = (t: ReturnType<typeof mount>): HTMLButtonElement => t.container.querySelector('[data-control="voice"]') as HTMLButtonElement;

  it('with no relay (text only) it is shown, with the item instruction', () => {
    const t = mount({ manifest: withPrompt() });
    expect(big(t).hidden).toBe(false);
    expect(big(t).querySelector('.bones-bubble-text')?.textContent).toBe('Say the word cat');
  });

  it('while the relay is connected it is hidden, and it comes back when the relay says voice is unavailable', () => {
    const t = mount({ manifest: withPrompt(), relay: true });
    expect(big(t).hidden).toBe(false); // still connecting: the coach is not speaking yet
    t.ws()!.open();
    expect(big(t).hidden).toBe(true);
    t.ws()!.receive({ v: 1, type: 'unavailable', reason: 'down', retryable: true });
    expect(big(t).hidden).toBe(false);
  });

  it('switching the voice off shows it, and switching it on again hides it, while the relay is connected', () => {
    const t = mount({ manifest: withPrompt(), relay: true });
    t.ws()!.open();
    expect(big(t).hidden).toBe(true);
    voiceControl(t).click();
    expect(big(t).hidden).toBe(false);
    voiceControl(t).click();
    expect(big(t).hidden).toBe(true);
  });
});

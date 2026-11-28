// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, ItemStep, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// Ordered steps on the lesson screen (app-ghostwriter task 6.4): the progress line, the live-region text, the notices and the speech
// language. A generic fixture App with made-up ids; no camera, no microphone, no network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const WRONG: CheckResult = { status: 'mistake', mistake: { code: 'oops', bodyPart: 'part', expected: 'x', actual: 'y', hint: 'try again' } };

class FakeNode {
  port: { onmessage: ((e: { data: Float32Array }) => void) | null } = { onmessage: null };
  disconnect(): void {}
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fakeWindow(): Window & typeof globalThis {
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
    AudioContext: FakeContext,
    crypto: { randomUUID: () => 'id' },
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
}

const steps = (): ItemStep[] => [
  { slot: 'stroke', label: 'p1', prompt: 'Write p1', guide: { strokes: [{ points: [[0, 0], [1, 1]] }] } },
  { slot: 'stroke', label: 'p2', guide: { strokes: [{ points: [[0, 0], [1, 1]] }] } },
  { slot: 'transcript', label: 'Say it', language: 'ta-IN', prompt: 'Now say it' },
];
const manifest = (withSteps = true): LessonManifest => ({
  id: 'demo',
  title: 'Demo',
  description: 'd',
  order: 0,
  landmarkers: [],
  inputs: ['touch', 'voice'],
  speechLanguages: ['en-IN', 'ta-IN'],
  stepNoun: 'Letter',
  supportLevels: ['s'],
  items: [{ id: 'w', label: 'w', pass: { consecutiveCorrect: 5 }, target: { say: 'ok' }, ...(withSteps ? { steps: steps() } : {}) } as Item],
  levels: [{ id: 'L', items: ['w'] }],
});

function mount(withSteps = true) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const strokeCalls: unknown[] = [];
  const stroke: Checker<never, 'stroke'> = { check: (input) => (strokeCalls.push(input), input.strokes.length >= 1 ? { status: 'correct' } : WRONG) };
  const say: Checker<never, 'transcript'> = { check: (input) => (input.text === 'ok' ? { status: 'correct' } : { status: 'uncertain' }) };
  const m0 = manifest(withSteps);
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: 'demo', title: 'Demo', description: 'd', manifest: m0, path: '/apps/demo/lesson.json' },
    registration: { strokeChecker: { checker: stroke as never, targetFor: (i: Item) => i.target }, transcriptChecker: { checker: say as never, targetFor: (i: Item) => i.target }, nonCameraPath: true } as AppRegistration,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const by = (text: string): HTMLButtonElement => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
  const line = (): HTMLElement => container.querySelector('.bones-step-line') as HTMLElement;
  const notice = (): string => container.querySelector('.bones-step-notice')?.textContent ?? '';
  const live = (): string => container.querySelector('.bones-sr-only[role="status"]')?.textContent ?? '';
  return { container, by, line, notice, live, strokeCalls };
}

function pointer(el: HTMLElement, type: string, x: number, y: number, t: number): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  for (const [k, v] of Object.entries({ pointerId: 1, isPrimary: true, clientX: x, clientY: y, timeStamp: t })) Object.defineProperty(e, k, { value: v, configurable: true });
  el.dispatchEvent(e);
}
function drawLine(canvas: HTMLElement): void {
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (canvas as HTMLCanvasElement).setPointerCapture = () => undefined;
  pointer(canvas, 'pointerdown', 40, 100, 1);
  pointer(canvas, 'pointermove', 190, 120, 2);
  pointer(canvas, 'pointerup', 340, 100, 3);
}
const write = (t: ReturnType<typeof mount>): void => {
  drawLine(t.container.querySelector('canvas.bones-touch-canvas') as HTMLElement);
  t.by('Done').click();
};
const type = (t: ReturnType<typeof mount>, text: string): void => {
  const input = t.container.querySelector('input[name="answer"]') as HTMLInputElement;
  input.value = text;
  input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};

describe('the step progress on the lesson screen (Req 5.7, 8.1, 13.4, 13.8)', () => {
  it('shows "Letter 1 of 2: p1" as text, moves on after Done, and announces the finished step', () => {
    const t = mount();
    expect(t.line().hidden).toBe(false);
    expect(t.line().textContent).toBe('Letter 1 of 2: p1');
    write(t);
    expect(t.line().textContent).toBe('Letter 2 of 2: p2');
    expect(t.live()).toBe('Letter 1 of 2. Done: p1. Next: p2.');
    write(t);
    expect(t.line().textContent).toBe('Say it');
    expect(t.live()).toBe('Letter 2 of 2. Done: p2. Next: Say it.');
  });

  it('preselects the speech language of a transcript step, and the learner can still change it', () => {
    const t = mount();
    const select = t.container.querySelector('select[name="answer-language"]') as HTMLSelectElement;
    expect(select.value).toBe('en-IN');
    write(t);
    expect(select.value).toBe('en-IN');
    write(t);
    expect(select.value).toBe('ta-IN');
    select.value = 'en-IN';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(select.value).toBe('en-IN'); // not forced back while the learner stays on the step
  });

  it('a typed answer before the writing is done gets "Let\'s write first!", is not judged, and keeps the text', () => {
    const t = mount();
    type(t, 'ok');
    expect(t.container.querySelector('form[aria-label="Type your answer"] p')?.textContent).toBe("Let's write first!");
    expect((t.container.querySelector('input[name="answer"]') as HTMLInputElement).value).toBe('ok');
    expect(t.line().textContent).toBe('Letter 1 of 2: p1');
  });

  it('Done in the saying step gets "Let\'s say it now!" and calls no stroke Checker', () => {
    const t = mount();
    write(t);
    write(t);
    const callsBefore = t.strokeCalls.length;
    t.by('Done').click();
    expect(t.container.textContent).toContain("Let's say it now!");
    expect(t.strokeCalls.length).toBe(callsBefore);
  });

  it('a typed answer in the saying step finishes the Item and the progress goes back to the first step', () => {
    const t = mount();
    write(t);
    write(t);
    type(t, 'ok');
    expect(t.line().textContent).toBe('Letter 1 of 2: p1');
  });

  it('an Item without steps shows no progress line', () => {
    const t = mount(false);
    expect(t.line().hidden).toBe(true);
    expect(t.line().textContent).toBe('');
  });
});

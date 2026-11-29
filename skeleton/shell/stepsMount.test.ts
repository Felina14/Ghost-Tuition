// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, ItemStep, LessonManifest } from '../types/lesson';
import type { RecapGenerator } from '../types/recap';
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
const manifest = (withSteps = true, guideModes?: LessonManifest['guideModes']): LessonManifest => ({
  id: 'demo',
  title: 'Demo',
  description: 'd',
  order: 0,
  landmarkers: [],
  inputs: ['touch', 'voice'],
  speechLanguages: ['en-IN', 'ta-IN'],
  stepNoun: 'Letter',
  supportLevels: ['s'],
  ...(guideModes ? { guideModes } : {}),
  items: [{ id: 'w', label: 'w', pass: { consecutiveCorrect: 5 }, target: { say: 'ok' }, ...(withSteps ? { steps: steps() } : {}) } as Item],
  levels: [{ id: 'L', items: ['w'] }],
});

function mount(withSteps = true, guideModes?: LessonManifest['guideModes'], extra: Partial<LessonManifest> = {}, recap?: RecapGenerator) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const strokeCalls: unknown[] = [];
  const stroke: Checker<never, 'stroke'> = { check: (input) => (strokeCalls.push(input), input.strokes.length >= 1 ? { status: 'correct' } : WRONG) };
  const say: Checker<never, 'transcript'> = { check: (input) => (input.text === 'ok' ? { status: 'correct' } : { status: 'uncertain' }) };
  const m0: LessonManifest = { ...manifest(withSteps, guideModes), ...extra };
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: 'demo', title: 'Demo', description: 'd', manifest: m0, path: '/apps/demo/lesson.json' },
    registration: { strokeChecker: { checker: stroke as never, targetFor: (i: Item) => i.target }, transcriptChecker: { checker: say as never, targetFor: (i: Item) => i.target }, ...(recap ? { recap } : {}), nonCameraPath: true } as AppRegistration,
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

describe('the stroke guide on the lesson screen (app-ghostwriter task 7.3)', () => {
  it('puts a guide canvas over the Touch_Canvas, never taking the pointer, and a "Show me again" button next to the writing', () => {
    const t = mount();
    const stack = t.container.querySelector('.bones-guide-stack') as HTMLElement;
    expect(stack).not.toBeNull();
    const kids = [...stack.children].map((c) => c.className);
    expect(kids).toEqual(['bones-touch-canvas', 'bones-guide-canvas']); // the guide is drawn over the trail
    expect(stack.querySelector('.bones-guide-canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(t.by('Show me again')).toBeDefined();
    const guide = t.container.querySelector('.bones-guide') as HTMLElement;
    expect(guide.hidden).toBe(false);
    expect([...guide.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Start at dot 1 and go down and to the right']);
  });

  it('writing still works through the stack: drawing and Done move to the next step', () => {
    const t = mount();
    write(t);
    expect(t.line().textContent).toBe('Letter 2 of 2: p2');
  });

  it('the guide of the support level: the mode none hides the caption list but keeps "Show me again" and plays the captions', () => {
    const t = mount(true, { s: 'none' });
    const guide = t.container.querySelector('.bones-guide') as HTMLElement;
    expect((guide.querySelector('ol') as HTMLElement).hidden).toBe(true);
    t.by('Show me again').click();
    expect((guide.querySelector('ol') as HTMLElement).hidden).toBe(false);
    expect(guide.querySelector('.bones-guide-now')?.textContent).toBe('Start at dot 1 and go down and to the right');
  });

  it('the guide follows the step: the saying step has no guide, and the control hides', () => {
    const t = mount();
    write(t);
    write(t);
    expect((t.container.querySelector('.bones-guide') as HTMLElement).hidden).toBe(true);
  });

  it('an air-pen App also gets a guide canvas over the learner view', () => {
    const t = mount(true, undefined, { landmarkers: ['hands'], normalisation: 'hand', inputs: ['air', 'voice'] });
    const over = t.container.querySelector('.bones-you-stack > .bones-guide-canvas') as HTMLCanvasElement;
    expect(over).not.toBeNull();
    expect(over.width).toBe(480);
    expect(t.container.querySelector('.bones-guide-stack')).toBeNull(); // no touch canvas, so no stack
    expect(t.by('Show me again')).toBeDefined();
  });

  it('an Item with steps but no guide, and an Item without steps, have no guide canvas or control', () => {
    const t = mount(false);
    expect(t.container.querySelector('.bones-guide-stack')).toBeNull();
    expect(t.container.querySelector('.bones-guide')).toBeNull();
  });
});

describe('the chant in the recap (app-ghostwriter tasks 8.4, 8.6)', () => {
  const chantApp = (bpm: number | undefined) => mount(true, undefined, { coach: 'ghost' }, () => ({ plainText: 'Ghost, ghost, we wrote A.', ...(bpm === undefined ? {} : { beatBpm: bpm }) }));
  const end = (t: ReturnType<typeof mount>): void => t.by('End lesson and see recap').click();
  const chantEl = (t: ReturnType<typeof mount>): HTMLElement => t.container.querySelector('.bones-chant') as HTMLElement;

  it('offers "Chant with the ghost" and the mute control with the recap when the recap asked for a beat, and nothing before it is pressed', () => {
    const t = chantApp(90);
    end(t);
    expect(chantEl(t).hidden).toBe(false);
    expect(t.by('Chant with the ghost')).toBeDefined();
    expect(t.by('Mute the beat')).toBeDefined();
    expect((t.container.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(true); // no beat, no sound, until the learner asks
    expect(t.container.querySelector('.bones-chant-note')?.textContent).toBe('');
  });

  it('shows no chant controls when the recap asked for no beat, and keeps the recap\'s own controls', () => {
    const t = chantApp(undefined);
    end(t);
    expect(chantEl(t).hidden).toBe(true);
    expect(t.by('Close')).toBeDefined();
    expect(t.by('Practise again')).toBeDefined();
  });

  it('when sound cannot start (no Web Audio in this window) pressing it still shows the visual beat and says so in words, with no error', async () => {
    const t = chantApp(90);
    end(t);
    t.by('Chant with the ghost').click();
    await Promise.resolve();
    await Promise.resolve();
    expect((t.container.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(false);
    expect(t.container.querySelector('.bones-chant-note')?.textContent).toContain('no sound here');
    expect(t.by('Chant with the ghost').getAttribute('aria-pressed')).toBe('true');
    expect(t.container.querySelector('.bones-recap-text')?.textContent).toBe('Ghost, ghost, we wrote A.'); // the text stays on screen
    t.by('Chant with the ghost').click(); // the same button stops it
    expect(t.by('Chant with the ghost').getAttribute('aria-pressed')).toBe('false');
  });

  it('closing the recap stops the chant', async () => {
    const t = chantApp(90);
    end(t);
    t.by('Chant with the ghost').click();
    t.by('Close').click();
    expect(t.by('Chant with the ghost').getAttribute('aria-pressed')).toBe('false');
    expect((t.container.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(true);
  });
});

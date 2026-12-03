// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAND_INDEX_TIP } from '../constants';
import type { GateState } from '../gate/gate';
import type { Landmark, LandmarkFrame, RequiredPartName } from '../types/frame';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// Task 15.3: the lesson screen with fake sources and generic fixture Checkers. No camera, no microphone, no network.

const ACTIVE: GateState = { phase: 'Active' };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'answer', expected: 'x', actual: 'y', hint: 'try again' } };

const items = (...targets: string[]): Item[] => targets.map((expected, i) => ({ id: `i${i}`, label: expected, pass: { consecutiveCorrect: 1 }, target: { expected } }));
const base = (over: Partial<LessonManifest>): LessonManifest => ({ id: 'app', title: 'App', description: 'd', order: 0, supportLevels: ['s'], items: items('cat', 'dog'), levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });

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

// ---- Fakes: a window, and a WebSocket that only records that it was made (there is no relay, so none must be) ----------

class FakeWS {
  static all: FakeWS[] = [];
  constructor(readonly url: string) {
    FakeWS.all.push(this);
  }
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  FakeWS.all = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function fakeWindow() {
  class FakeContext {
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
    navigator: {},
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
}

interface Opts {
  readonly manifest: LessonManifest;
  readonly registration?: Partial<AppRegistration>;
  readonly gate?: () => GateState;
}
function mount(o: Opts) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  let now = 0;
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => now } });
  let sessions = 0;
  const ctx: LessonMountContext = {
    app: { id: o.manifest.id, title: o.manifest.title, description: 'd', manifest: o.manifest, path: `/apps/${o.manifest.id}/lesson.json` },
    registration: (o.registration ?? {}) as AppRegistration,
    container,
    gateState: o.gate ?? (() => ACTIVE),
    newSession: () => void sessions++,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const itemLine = (): string => container.querySelector('.bones-item-line')?.textContent ?? '';
  const by = (text: string): HTMLButtonElement => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
  const endAndRead = (): string => {
    by('End lesson and see recap').click();
    return container.querySelector('.bones-recap-text')?.textContent ?? '';
  };
  return { m, container, itemLine, by, endAndRead, advance: (ms: number) => void (now += ms), sessions: () => sessions };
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
    expect(FakeWS.all).toHaveLength(0); // there is no relay: no socket at all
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

// ---- 15.2: the coach reaches the Avatar and the Voice_Coach ------------------------------------------------------

describe('the manifest coach reaches the Avatar and the captions (15.2)', () => {
  it('a ghost App is labelled "Ghost" everywhere, its captions say "Ghost", and no socket is opened', () => {
    const manifest = base({ id: 'ghost-app', inputs: ['touch'], coach: 'ghost' });
    const t = mount({ manifest, registration: { transcriptChecker: { checker: wordChecker([]) as never, targetFor: (i) => i.target } } });
    // visual-design 5.3: the coach and the learner now have a canvas each, in their own panels.
    expect(t.container.querySelector('canvas.bones-demo-canvas')?.getAttribute('aria-label')).toBe('Ghost showing the movement');
    expect(t.container.querySelector('[aria-label="Ghost updates"]')).not.toBeNull();
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    const lines = [...t.container.querySelectorAll('.bones-caption')].map((l) => l.textContent ?? '');
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l.startsWith('Ghost')).toBe(true);
    expect(FakeWS.all).toEqual([]);
    // The lesson itself never says Bones for a ghost coach. The Top_Bar keeps the product name for screen readers only.
    for (const part of t.container.querySelectorAll('main, footer')) expect(part.textContent).not.toContain('Bones');
    expect(t.container.querySelector('header')?.textContent?.replace(/Bones/, '')).not.toContain('Bones');
  });

  it('an App without a coach field uses Bones', () => {
    const t = mount({ manifest: base({ id: 'plain-app', inputs: ['touch'] }), registration: { transcriptChecker: { checker: wordChecker([]) as never, targetFor: (i) => i.target } } });
    const input = t.container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = 'cat';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(t.container.querySelector('canvas.bones-demo-canvas')?.getAttribute('aria-label')).toBe('Bones showing the movement');
    const lines = [...t.container.querySelectorAll('.bones-caption')].map((l) => l.textContent ?? '');
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l.startsWith('Bones')).toBe(true);
  });
});

// ---- Unmount ------------------------------------------------------------------------------------------------------

describe('unmount', () => {
  it('removes every input control and listener', () => {
    const manifest = base({ id: 'all-app', inputs: ['touch'] });
    const t = mount({ manifest, registration: { strokeChecker: { checker: strokeChecker([]) as never, targetFor: (i) => i.target } } });
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
    t.m.unmount();
    mounts = mounts.filter((x) => x !== t.m);
    expect(t.container.querySelector('.bones-lesson')).toBeNull();
    key('keydown', 't'); // a key after unmount does nothing and must not throw
  });
});

// first-run-fixes P-F16 (task 5.5): the large instruction bubble in the demonstration panel. With no voice it always shows (lean-skeleton 4.2).
describe('first-run-fixes: the instruction bubble', () => {
  const withPrompt = (): LessonManifest => base({ id: 'voice-bubble', inputs: ['touch'], items: [{ id: 'i0', label: 'cat', prompt: 'Say the word cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } }], levels: [{ id: 'L', items: ['i0'] }] });
  const big = (t: ReturnType<typeof mount>): HTMLElement => t.container.querySelector('.bones-demo-panel .bones-bubble--large') as HTMLElement;

  it('is shown, with the item instruction, and there is no Voice control to hide it', () => {
    const t = mount({ manifest: withPrompt() });
    expect(big(t).hidden).toBe(false);
    expect(big(t).querySelector('.bones-bubble-text')?.textContent).toBe('Say the word cat');
    expect(t.container.querySelector('[data-control="voice"]')).toBeNull();
  });
});

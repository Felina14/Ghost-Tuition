// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import { SOCKET_OPEN } from '../voice/client';
import type { AppEvent, CheckResult, Interpreter } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { RecapGenerator } from '../types/recap';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// App_Event results through the steps of the lesson screen, and the recap of a lesson made of written-then-read Items (app-braille task 10.1 and 10.3). A made-up App.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const items: Item[] = ['x', 'y'].map((id) => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 2 },
  steps: [
    { slot: 'event', label: 'Do it', prompt: `Do ${id}`, commit: true },
    { slot: 'transcript', label: 'Say it', prompt: `Say ${id}`, accepts: ['event'], commit: true },
  ],
}));
const manifest: LessonManifest = { id: 'steps-app', title: 'Steps app', description: 'd', order: 0, landmarkers: [], inputs: ['voice'], speechLanguages: ['en-US'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['x', 'y'] }] };

const interpreter: Interpreter<null> = {
  eventTypes: ['verdict'],
  initial: () => null,
  step: (s, input) => ({ state: s, events: input.kind === 'key' && 'cm'.includes(input.key) ? [{ type: 'verdict', payload: { key: input.key } }] : [] }),
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: () => null,
};
const onAppEvent = (e: AppEvent): CheckResult | null =>
  e.payload['key'] === 'c' ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'w', bodyPart: 'part', expected: 'e', actual: 'a', hint: 'try again' } };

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
    this.onmessage?.({ data: JSON.stringify({ v: 1, type: 'ready', sessionId: 's' }) });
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

function mount(recap: RecapGenerator) {
  const win = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    WebSocket: FakeWS,
    AudioContext: class {},
    crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() },
    navigator: {},
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: 'wss://relay.test/voice' });
  const ctx: LessonMountContext = {
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/steps-app/lesson.json' },
    registration: { interpreter, onAppEvent, recap } as unknown as AppRegistration,
    camera: false,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  FakeWS.all[0]?.open();
  const press = (k: string): void => void document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { container, press, ws: () => FakeWS.all[0], dialog: () => container.querySelector('[role="dialog"]') as HTMLElement, line: () => container.querySelector('.bones-item-line')?.textContent ?? '' };
}

describe('steps that take an event result, in the lesson screen (Req 7.8, 11.4 to 11.6)', () => {
  it('moves from the write step to the read step on a correct event, shows the step, and passes the Item on the second correct', () => {
    const t = mount(() => ({ plainText: 'plain' }));
    expect(t.container.querySelector('.bones-step-line')?.textContent).toBe('Do it');
    t.press('c');
    expect(t.container.querySelector('.bones-step-line')?.textContent).toBe('Say it');
    expect(t.line()).toBe('Now practising: x');
    t.press('c');
    expect(t.line()).toBe('Now practising: y');
    expect(t.container.querySelector('.bones-step-line')?.textContent).toBe('Do it');
  });

  it('puts a mistake in the read step back to the write step of the same Item', () => {
    const t = mount(() => ({ plainText: 'plain' }));
    t.press('c');
    t.press('m');
    expect(t.line()).toBe('Now practising: x');
    expect(t.container.querySelector('.bones-step-line')?.textContent).toBe('Do it');
  });
});

describe('the recap of a lesson of written-then-read Items (Req 12.1, 12.4)', () => {
  const generator: RecapGenerator = (r) => ({ plainText: `Learned: ${r.learned.join(', ')}. To practise: ${r.practise.join(', ')}.` });

  it('shows the App\'s plain text when the lesson is finished, and sends no recap request to the relay', () => {
    const t = mount(generator);
    for (const k of ['c', 'c', 'c', 'c']) t.press(k);
    expect(t.dialog().hidden).toBe(false);
    expect(t.dialog().querySelector('.bones-recap-text')?.textContent).toBe('Learned: x, y. To practise: .');
    expect(t.ws()?.sent.map((m) => m['type'])).not.toContain('recap_request');
  });

  it('shows what was learned and what to practise when the learner ends the session early, and the lesson is left as it was', () => {
    const t = mount(generator);
    t.press('m');
    t.press('c');
    t.press('c');
    const before = t.line();
    (Array.from(t.container.querySelectorAll('button')).find((b) => b.textContent === 'End lesson and see recap') as HTMLButtonElement).click();
    expect(t.dialog().querySelector('.bones-recap-text')?.textContent).toBe('Learned: x. To practise: .');
    expect(t.line()).toBe(before);
    expect(t.ws()?.sent.map((m) => m['type'])).not.toContain('recap_request');
  });

  it('would send a request for a creative recap only if the App asked for one (the check above can fail)', () => {
    const t = mount((r) => ({ plainText: `Learned: ${r.learned.join(', ')}`, creativeStyle: 'rhyme' }));
    for (const k of ['c', 'c', 'c', 'c']) t.press(k);
    expect(t.ws()?.sent.map((m) => m['type'])).toContain('recap_request');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { RecapGenerator } from '../types/recap';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// App_Event results in the lesson screen, and the recap of a lesson made of Items judged from events (app-braille task 10.3). A made-up App.

const ACTIVE: GateState = { phase: 'Active' };
const items: Item[] = ['x', 'y'].map((id) => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 2 },
}));
const manifest: LessonManifest = { id: 'steps-app', title: 'Steps app', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['x', 'y'] }] };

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

/** A WebSocket that records every socket the lesson opens. Since lean-skeleton task 4 there is no relay, so none must ever be made. */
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
  const build = createLessonMount({ win, doc: document, clock: { now: () => 0 } });
  const ctx: LessonMountContext = {
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/steps-app/lesson.json' },
    registration: { interpreter, onAppEvent, recap } as unknown as AppRegistration,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const press = (k: string): void => void document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { container, press, dialog: () => container.querySelector('[role="dialog"]') as HTMLElement, line: () => container.querySelector('.bones-item-line')?.textContent ?? '' };
}

describe('the recap of a lesson of Items judged from events (Req 12.1, 12.4)', () => {
  const generator: RecapGenerator = (r) => ({ plainText: `Learned: ${r.learned.join(', ')}. To practise: ${r.practise.join(', ')}.` });

  it('shows the App\'s plain text when the lesson is finished, and opens no socket', () => {
    const t = mount(generator);
    for (const k of ['c', 'c', 'c', 'c']) t.press(k);
    expect(t.dialog().hidden).toBe(false);
    expect(t.dialog().querySelector('.bones-recap-text')?.textContent).toBe('Learned: x, y. To practise: .');
    expect(FakeWS.all).toEqual([]);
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
    expect(FakeWS.all).toEqual([]);
  });

  it('a generator that still asks for a creative recap gets the default text, and no socket is opened (lean-skeleton 4.3)', () => {
    const t = mount((r) => ({ plainText: `Learned: ${r.learned.join(', ')}`, creativeStyle: 'rhyme' }) as never);
    for (const k of ['c', 'c', 'c', 'c']) t.press(k);
    expect(t.dialog().querySelector('.bones-recap-text')?.textContent).toBe('Today you learned: x, y.');
    expect(FakeWS.all).toEqual([]);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// The recap wiring in the lesson screen (task 13.2), with a fake window, no relay and a fake clock.

const items: Item[] = ['cat', 'dog'].map((label, i) => ({ id: `i${i}`, label, pass: { consecutiveCorrect: 1 } }));
const manifest: LessonManifest = { id: 'words', title: 'Words', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0', 'i1'] }] };

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };

/** Key c answers correctly, key m wrongly. */
const interpreter: Interpreter<null> = {
  eventTypes: ['verdict'],
  initial: () => null,
  step: (s, input) => ({ state: s, events: input.kind === 'key' && 'cm'.includes(input.key) ? [{ type: 'verdict', payload: { key: input.key } }] : [] }),
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: () => null,
};
const onAppEvent = (e: AppEvent): CheckResult | null =>
  e.payload['key'] === 'c' ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'w', bodyPart: 'word', expected: 'cat', actual: 'x', hint: 'try again' } };

class FakeSocket {
  readyState = 0;
  onopen = null;
  onmessage = null;
  onclose = null;
  onerror = null;
  send(): void {}
  close(): void {}
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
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

function mount(opts: { registration?: Partial<AppRegistration>; gate?: () => GateState } = {}) {
  let now = 0;
  const win = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    WebSocket: FakeSocket,
    AudioContext: class {},
    crypto: { randomUUID: () => 'uuid' },
    navigator: {},
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  let sessions = 0;
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: 'words', title: 'Words', description: 'd', manifest, path: '/apps/words/lesson.json' },
    registration: { interpreter, onAppEvent, ...(opts.registration ?? {}) } as AppRegistration,
    camera: false,
    container,
    gateState: opts.gate ?? (() => ACTIVE),
    newSession: () => void sessions++,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const dialog = (): HTMLElement => container.querySelector('[role="dialog"]') as HTMLElement;
  const press = (k: string): void => void document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const liveText = (): string => (container.querySelector('div.bones-sr-only[role="status"]')?.textContent ?? '');
  return { m, container, dialog, press, sessions: () => sessions, liveText, setNow: (t: number) => void (now = t) };
}
const endButton = (c: HTMLElement): HTMLButtonElement => [...c.querySelectorAll('button')].find((b) => b.textContent === 'End lesson and see recap') as HTMLButtonElement;

describe('recap wiring in the lesson screen (13.2)', () => {
  it('has a recap panel, hidden, and an "End lesson and see recap" button', () => {
    const t = mount();
    expect(t.dialog()).not.toBeNull();
    expect(t.dialog().hidden).toBe(true);
    expect(endButton(t.container)).toBeDefined();
    expect(endButton(t.container).type).toBe('button');
  });

  it('shows the recap when the lesson completes: all items passed', () => {
    const t = mount();
    t.press('c'); // cat
    expect(t.dialog().hidden).toBe(true); // one item to go
    t.press('c'); // dog
    expect(t.dialog().hidden).toBe(false);
    expect(t.dialog().querySelector('.bones-recap-text')!.textContent).toBe('Today you learned: cat, dog.');
    expect(document.activeElement).toBe(t.dialog().querySelector('h2'));
  });

  it('shows the recap when the learner ends the session, with what was learned and what needs practice', () => {
    const t = mount();
    t.press('c'); // cat learned
    t.press('m'); // dog attempted, not passed
    endButton(t.container).click();
    expect(t.dialog().hidden).toBe(false);
    expect(t.dialog().querySelector('.bones-recap-text')!.textContent).toBe('Today you learned: cat. Keep practising: dog.');
  });

  it('ending a session while the gate is Paused still shows the recap at once', () => {
    let gate = ACTIVE;
    const t = mount({ gate: () => gate });
    t.press('c');
    gate = PAUSED;
    endButton(t.container).click();
    expect(t.dialog().hidden).toBe(false);
  });

  it('uses the App\'s recap generator when it registers one, and the default text otherwise', () => {
    const t = mount({ registration: { recap: (r) => ({ plainText: `You learned ${r.learned.length} word. Brilliant!` }) } });
    t.press('c');
    endButton(t.container).click();
    expect(t.dialog().querySelector('.bones-recap-text')!.textContent).toBe('You learned 1 word. Brilliant!');
  });

  it('works offline: there is no relay, so the plain recap stands and no creative request is waited for', () => {
    const t = mount({ registration: { recap: () => ({ plainText: 'Plain!', creativeStyle: 'rhyme' }) } });
    endButton(t.container).click();
    expect(t.dialog().hidden).toBe(false);
    expect(t.dialog().querySelector('.bones-recap-text')!.textContent).toBe('Plain!');
    expect((t.dialog().querySelector('.bones-recap-waiting') as HTMLElement).hidden).toBe(true);
    expect((t.dialog().querySelector('.bones-recap-badge') as HTMLElement).hidden).toBe(true);
  });

  it('Practise again calls the Shell\'s new-session function once, and Close does not', () => {
    const t = mount();
    t.press('c');
    endButton(t.container).click();
    const buttons = [...t.dialog().querySelectorAll('button')];
    buttons.find((b) => b.textContent === 'Close')!.click();
    expect(t.sessions()).toBe(0);
    expect(t.dialog().hidden).toBe(true);
    const t2 = mount();
    endButton(t2.container).click();
    [...t2.dialog().querySelectorAll('button')].find((b) => b.textContent === 'Practise again')!.click();
    expect(t2.sessions()).toBe(1);
  });

  it('the recap is announced through the lesson live region, once', () => {
    const t = mount();
    t.press('c');
    endButton(t.container).click();
    endButton(t.container).click();
    expect(t.liveText()).toContain('Lesson recap. Today you learned: cat.');
  });

  it('the recap comes once per session: ending after completing does not show it again or reset it', () => {
    const t = mount();
    t.press('c');
    t.press('c');
    const text = t.dialog().querySelector('.bones-recap-text')!.textContent;
    endButton(t.container).click();
    expect(t.dialog().querySelector('.bones-recap-text')!.textContent).toBe(text);
  });

  it('does not change the lesson: the item line and result state are as they were after the recap opens', () => {
    const t = mount();
    t.press('c');
    const before = t.container.textContent?.replace(/Lesson recap[\s\S]*Practise again/, '');
    endButton(t.container).click();
    expect(t.container.textContent).toContain('Now practising: dog');
    expect(before).toContain('Now practising: dog');
  });

  it('unmount removes the panel and its Escape listener', () => {
    const t = mount();
    endButton(t.container).click();
    t.m.unmount();
    mounts = mounts.filter((x) => x !== t.m);
    expect(t.container.querySelector('[role="dialog"]')).toBeNull();
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import type { Checker, Interpreter, JsonValue } from '../skeleton/types/judging';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { boardStageArt } from '../apps/abacus/work/index';
import { extras } from '../apps/abacus/extras';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';

// The prompt token on the lesson screen (tasks.md 16.4). A fixture Interpreter and Checker with made-up ids; no App, camera or network.

const ACTIVE: GateState = { phase: 'Active' };
const items: Item[] = ['one', 'two'].map((id) => ({ id, label: id, pass: { consecutiveCorrect: 1 } }));
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['full'], inputs: ['touch'], items, levels: [{ id: 'L', items: ['one', 'two'] }], ...over });

/** Commits one prompt text, whatever the state. */
const prompting = (commit: JsonValue = { prompt: { text: 'Problem' } }): Interpreter<null> => ({ eventTypes: ['x'], initial: () => null, step: (s) => ({ state: s, events: [] }), inProgress: () => false, resetGesture: (s) => s, committed: () => commit });
/** "ok" is correct, "no" a mistake, anything else uncertain. */
const checker: Checker<never, 'transcript'> = { check: (t) => (t.text === 'ok' ? { status: 'correct' } : t.text === 'no' ? { status: 'mistake', mistake: { code: 'w', bodyPart: 'a', expected: 'e', actual: 'x', hint: 'h' } } : { status: 'uncertain' }) };

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function mount(m: LessonManifest, reg: { interpreter?: Interpreter<null>; transcriptChecker?: boolean }, o: { search?: string; timers?: boolean } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const pending: Array<() => void> = [];
  const win = {
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined,
    ...(o.timers ? { setTimeout: (cb: () => void) => pending.push(cb), clearTimeout: () => undefined } : {}),
    crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined,
    ...(o.search !== undefined ? { location: { search: o.search } } : {}),
  } as unknown as Window & typeof globalThis;
  const build = createLessonMount({ win, doc: document, clock: { now: () => 0 } });
  const registration = { ...(reg.interpreter ? { interpreter: reg.interpreter, stageArt: boardStageArt } : {}), ...(reg.transcriptChecker ? { transcriptChecker: { checker: checker as never, targetFor: (i: Item) => i.target }, extras } : {}) } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const answer = (text: string): void => {
    const input = container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  const tokens = (): string[] => [...container.querySelectorAll('.bones-prompt-token')].map((e) => e.getAttribute('aria-label') ?? '');
  const announced = (): string => [...container.querySelectorAll('.bones-sr-only[role="status"]')].map((e) => e.textContent ?? '').join('|');
  return { mounted, container, answer, tokens, announced, runTimers: () => { while (pending.length) (pending.shift() as () => void)(); } };
}

describe('the prompt token on the lesson screen', () => {
  it('shows a ghost with the prompt text in the learner\'s panel', () => {
    const t = mount(manifest(), { interpreter: prompting(), transcriptChecker: true });
    expect(t.tokens()).toEqual(['Problem']);
    const stage = t.container.querySelector('.bones-prompt') as HTMLElement;
    expect(stage.closest('.bones-work-view')).not.toBeNull(); // the board's App draws it in its own work view (true-skeleton task 4)
    expect(stage.querySelector('svg[data-character="ghost"]')).not.toBeNull();
    expect(t.container.querySelector('.bones-prompt-result')).not.toBeNull();
  });

  it('puts the ghost above the board when there is one', () => {
    const board: JsonValue = { columns: [{ upper: 0, lower: 0, value: 0, label: 'C' }], inUse: 1, selected: null, highlight: null };
    const t = mount(manifest(), { interpreter: prompting({ prompt: { text: 'Problem' }, board }), transcriptChecker: true });
    const stage = t.container.querySelector('.bones-prompt') as HTMLElement;
    const fig = t.container.querySelector('figure.bones-board') as HTMLElement;
    expect(stage.compareDocumentPosition(fig) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the ghost on a mistake and an uncertain result', () => {
    const t = mount(manifest(), { interpreter: prompting(), transcriptChecker: true });
    t.answer('no');
    t.answer('hmm');
    expect(t.tokens()).toEqual(['Problem']);
    expect(t.container.querySelectorAll('.bones-prompt-token--banishing')).toHaveLength(0);
    expect(t.announced()).not.toContain('Banished');
  });

  it('banishes the ghost on a correct result, announces "Banished!" once, and brings a new ghost for the next Item', () => {
    const t = mount(manifest(), { interpreter: prompting(), transcriptChecker: true }, { timers: true });
    t.answer('ok');
    const banishing = t.container.querySelectorAll('.bones-prompt-token--banishing');
    expect(banishing).toHaveLength(1);
    expect(banishing[0]?.classList.contains('bones-prompt-token--solved')).toBe(true);
    expect((t.container.querySelector('.bones-prompt-result') as HTMLElement).hidden).toBe(false);
    expect(t.announced()).toContain('Banished!');
    // The next Item's ghost floats in beside the one that is leaving.
    expect(t.tokens()).toEqual(['Problem', 'Problem']);
    t.runTimers();
    expect(t.tokens()).toEqual(['Problem']);
    expect(t.container.querySelectorAll('.bones-prompt-token--banishing')).toHaveLength(0);
  });

  it('removes the ghost after its fade on the page\'s own timers when the window has none, and still shows the words', () => {
    vi.useFakeTimers();
    try {
      const t = mount(manifest(), { interpreter: prompting(), transcriptChecker: true });
      t.answer('ok');
      vi.runOnlyPendingTimers();
      expect(t.tokens()).toEqual(['Problem']);
      expect((t.container.querySelector('.bones-prompt-result') as HTMLElement).hidden).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows nothing for an App that commits no prompt', () => {
    for (const commit of [{ value: 1 }, null, { prompt: { text: '' } }] as JsonValue[]) {
      const t = mount(manifest(), { interpreter: prompting(commit), transcriptChecker: true });
      expect(t.container.querySelector('.bones-prompt')).toBeNull();
    }
    expect(mount(manifest(), { transcriptChecker: true }).container.querySelector('.bones-prompt')).toBeNull();
  });

  it('says once in a diagnostic when a prompt that was valid becomes invalid, and keeps the ghost it has', () => {
    const lines: string[] = [];
    const before = setDiagnosticSink((l) => void lines.push(l));
    try {
      let n = 0;
      const odd: Interpreter<null> = { ...prompting(), committed: () => (n++ < 2 ? { prompt: { text: 'Problem' } } : { prompt: { text: '' } }) };
      const t = mount(manifest(), { interpreter: odd, transcriptChecker: true });
      t.answer('no');
      t.answer('no');
      t.answer('no');
      expect(lines.filter((l) => l.includes('prompt'))).toHaveLength(1);
      expect(t.tokens()).toEqual(['Problem']);
    } finally {
      setDiagnosticSink(before);
    }
  });

  it('is removed when the lesson screen is unmounted', () => {
    const t = mount(manifest(), { interpreter: prompting(), transcriptChecker: true }, { timers: true });
    t.answer('ok');
    t.mounted.unmount();
    mounts = mounts.filter((m) => m !== t.mounted);
    expect(t.container.querySelector('.bones-prompt')).toBeNull();
    expect(() => t.runTimers()).not.toThrow();
  });

  it('works together with practice-test mode: both hear every result, and the lesson goes the same way as without them', () => {
    const on = mount(manifest(), { interpreter: prompting(), transcriptChecker: true }, { search: '?test=1', timers: true });
    const off = mount(manifest(), { interpreter: prompting(), transcriptChecker: true }, { timers: true });
    for (const t of [on, off]) {
      t.answer('no');
      t.answer('ok');
      t.answer('ok');
    }
    expect(on.container.querySelector('.bones-practice [role="status"]')?.textContent).toBe('Attempts 3, Correct 2, Mistake 1, Uncertain 0');
    expect(off.container.querySelector('.bones-practice')).toBeNull();
    expect(on.tokens()).toEqual(off.tokens());
    expect(on.announced()).toBe(off.announced());
    expect(on.container.querySelector('.bones-recap-text')?.textContent ?? '').toBe(off.container.querySelector('.bones-recap-text')?.textContent ?? '');
  });
});

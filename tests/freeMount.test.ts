// @vitest-environment jsdom
// The free input on the real lesson screen (task 8). Since screens-look a board App gets the Look bar screen: the field is a pill beside Check, and the
// bubble gives the item's instruction (its label), never a demonstration caption (screens-look review). the control, the demonstration of the free item in the "<coach> shows you" panel, reduced-motion stepping, and
// the verdicts. A fixture App with made-up ids: a one-column counter judged by value. No App, camera, microphone or network.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import { FREE_TEXT } from '../apps/abacus/freeInput/control';
import { createExtras } from '../apps/abacus/extras';
import type { DemoStep } from '../skeleton/demo/model';
import type { GateState } from '../skeleton/gate/gate';
import type { AppEvent, CheckResult, Interpreter, JsonValue } from '../skeleton/types/judging';
import type { FreeInput } from '../apps/abacus/freeInput/types';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { boardStageArt } from '../apps/abacus/work/index';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';

const ACTIVE: GateState = { phase: 'Active' };
const items: Item[] = [{ id: 'i0', label: 'first', pass: { consecutiveCorrect: 2 }, target: { start: 0, answer: 1 }, demo: ['Push one up'] }];
const manifest: LessonManifest = { id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['visible', 'invisible'], inputs: ['touch'], items, levels: [{ id: 'L', items: ['i0'] }] };

type S = { readonly value: number };
const LABEL = 'Column 0';
const counter: Interpreter<S> = {
  eventTypes: ['done', 'reset'],
  initial: () => ({ value: 0 }),
  step: (s, input) => {
    if (input.kind === 'context') return { state: { value: typeof input.target['start'] === 'number' ? input.target['start'] : 0 }, events: [{ type: 'reset', payload: {} }] };
    if (input.kind !== 'key') return { state: s, events: [] };
    if (input.key === 'ArrowUp') return { state: { value: Math.min(4, s.value + 1) }, events: [] };
    if (input.key === 'Enter') return { state: s, events: [{ type: 'done', payload: { value: s.value } }] };
    return { state: s, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: (s): JsonValue => ({ board: { columns: [{ upper: 0, lower: s.value, value: s.value, label: LABEL }], inUse: 1, selected: null, highlight: null }, live: { text: `Shows ${s.value}.` } }),
};
const answer = (item: Item | null): number => (item?.target?.['answer'] as number | undefined) ?? -1;
const onAppEvent = (e: AppEvent, item: Item | null): CheckResult | null =>
  e.type !== 'done' ? null : e.payload['value'] === answer(item) ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'off', bodyPart: LABEL, expected: String(answer(item)), actual: String(e.payload['value']), hint: `Make it ${answer(item)}` } };
const freeItem: Item = { id: 'free-1-3', label: '1 to 3', pass: { consecutiveCorrect: 1 }, target: { start: 1, answer: 3 } };
const freeInput: FreeInput = {
  label: 'Ask for one',
  hint: 'Try go 1 3',
  resolve: (req) => (req.text === 'go 1 3' ? { kind: 'item', item: freeItem } : req.explicit ? { kind: 'message', message: 'Try go 1 3' } : { kind: 'ignore' }),
};
/** Three board steps for the free item, and none for the lesson item (its own `demo` text is used). */
const demonstrate = (item: Item): readonly DemoStep[] | null =>
  item.id !== freeItem.id ? null : [1, 2, 3].map((n) => ({ caption: `Free step ${n}`, visual: { kind: 'board', board: { columns: [{ upper: 0, lower: n as 1 | 2 | 3, value: n, label: LABEL }], inUse: 1, selected: null, highlight: 0 } } }));

let mounts: LessonMount[] = [];
let quiet: ReturnType<typeof setDiagnosticSink> | null = null;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  quiet = setDiagnosticSink(() => undefined);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
  if (quiet) setDiagnosticSink(quiet);
});

function fakeWindow(reduced: boolean) {
  const matchMedia = (q: string) => ({ matches: reduced && q.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined });
  return { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia } as unknown as Window & typeof globalThis;
}

function mount(o: { reduced?: boolean; free?: boolean } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  let now = 0;
  const build = createLessonMount({ win: fakeWindow(o.reduced ?? false), doc: document, clock: { now: () => now } });
  const registration = { interpreter: counter, onAppEvent, demonstrate, stageArt: boardStageArt, ...(o.free === false ? {} : { extras: createExtras(freeInput) }) } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/fixture/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const q = <T extends Element>(sel: string): T | null => container.querySelector(sel) as T | null;
  const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const ask = (text: string): void => {
    q<HTMLButtonElement>('.bones-free-toggle')?.click(); // the pill form has no toggle
    const input = q<HTMLInputElement>('.bones-free-form input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
    (document.activeElement as HTMLElement | null)?.blur(); // the board's keys go to the lesson only when no field has focus
  };
  const button = (label: string, within = ''): HTMLButtonElement | undefined => [...container.querySelectorAll(`${within} button`.trim())].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
  return {
    container,
    q,
    key,
    ask,
    button,
    advance: (ms: number) => void (now += ms),
    itemLine: () => q('.bones-item-line')?.textContent ?? '',
    status: () => q('.bones-free-status-text')?.textContent ?? '',
    // The Look bar board draws the outline and its "Check here" tag on the canvas; its accessible name says the same in words.
    mistakeOutline: () => ((container.querySelector('canvas.bones-board-canvas')?.getAttribute('aria-label') ?? '').includes('Check here') ? 1 : 0),
    bubble: () => q('.bones-lean-bubble')?.textContent ?? '',
    reason: () => q<HTMLElement>('.bones-free-reason'),
  };
}

describe('the free input on the lesson screen', () => {
  it('is there, in the learner panel, only when the App\'s extras add a free input', () => {
    const t = mount();
    const control = t.q('.bones-free');
    expect(control).not.toBeNull();
    expect(control?.closest('.bones-lean-action')).not.toBeNull(); // the pill beside Check (screens-look Req 2.11)
    expect(t.q('.bones-free-form input')?.getAttribute('placeholder')).toBe('Ask for one');
    document.body.replaceChildren();
    mounts.forEach((m) => m.unmount());
    mounts = [];
    expect(mount({ free: false }).q('.bones-free')).toBeNull();
  });

  it("shows a message in the field's live region and changes nothing else", () => {
    const t = mount({ reduced: true }); // nothing plays by itself, so the field is available at once
    const before = t.itemLine();
    t.ask('hello');
    expect(t.q('.bones-free-message')?.textContent).toBe('Try go 1 3');
    expect(t.itemLine()).toBe(before);
    expect(t.q<HTMLElement>('.bones-free-card')?.hidden).toBe(true);
  });

  it('puts the free item\'s instruction in the speech bubble, then goes back to the lesson item on leave', () => {
    const t = mount({ reduced: true });
    expect(t.itemLine()).toBe('Now practising: first');
    t.ask('go 1 3');
    expect(t.itemLine()).toBe('Now practising: 1 to 3');
    expect(t.bubble()).toContain('1 to 3');
    expect(t.bubble()).not.toContain('Free step');
    expect(t.container.textContent).not.toContain('Bones shows you');
    expect(t.q<HTMLElement>('.bones-free-card')?.hidden).toBe(false);
    expect(t.status()).toBe(FREE_TEXT.practising);
    t.button(FREE_TEXT.leave)?.click();
    expect(t.itemLine()).toBe('Now practising: first');
    expect(t.bubble()).toContain('first');
    expect(t.q<HTMLElement>('.bones-free-card')?.hidden).toBe(true);
  });

  it('under reduced motion does not play by itself and steps through with the Step forward control', () => {
    const t = mount({ reduced: true });
    t.ask('go 1 3');
    const status = () => [...t.container.querySelectorAll('.bones-tray [aria-live="polite"]')].map((e) => e.textContent ?? '').join('');
    const forward = t.button('Step forward');
    expect(forward).toBeDefined();
    expect(forward?.getAttribute('aria-disabled')).toBe('false');
    // Not playing: the field is available at once, with no "wait" reason.
    expect(t.reason()?.hidden).toBe(true);
    // Stepping shows each step on the board, with its words in the bubble (screens-look 6.3).
    forward?.click();
    expect(t.bubble()).toContain('Free step 2');
    forward?.click();
    expect(t.bubble()).toContain('Free step 3');
    expect(forward?.getAttribute('aria-disabled')).toBe('true'); // the last step
    expect(status()).not.toBe('');
  });

  it('with motion on plays by itself, and the field says why it waits until the demonstration is paused', () => {
    const t = mount({ reduced: false });
    t.ask('go 1 3');
    const submit = t.q<HTMLButtonElement>('.bones-free-form button[type="submit"]');
    expect(submit?.getAttribute('aria-disabled')).toBe('true');
    expect(t.reason()?.textContent).toBe(FREE_TEXT.demoPlaying);
    t.button('Pause', '.bones-tray')?.click(); // the demonstration's own Pause (in the tray with the other controls), not the lesson's
    expect(submit?.getAttribute('aria-disabled')).toBe('false');
    expect(t.reason()?.hidden).toBe(true);
  });

  it('is unavailable while the lesson\u2019s own demonstration plays, with the reason, and asks nothing', () => {
    const t = mount({ reduced: false });
    t.ask('hello');
    expect(t.q('.bones-free-message')?.textContent).toBe('');
    expect(t.reason()?.textContent).toBe(FREE_TEXT.demoPlaying);
  });

  it('a mistake outlines the column it names with a "Check here" label; a correct value clears it and says Correct!', () => {
    const t = mount({ reduced: true });
    t.ask('go 1 3');
    t.key('ArrowUp'); // 2
    t.key('Enter');
    expect(t.status()).toBe('Make it 3');
    expect(t.q<HTMLElement>('.bones-free-card')?.dataset['status']).toBe('mistake');
    expect(t.mistakeOutline()).toBe(1);
    expect(t.q('canvas.bones-board-canvas')?.getAttribute('aria-label')).toContain('Check here: Column 0.');
    // Try again: the board goes back to the start of the free item, and the outline goes.
    t.button(FREE_TEXT.retry)?.click();
    expect(t.mistakeOutline()).toBe(0);
    t.key('ArrowUp');
    t.key('ArrowUp'); // 3
    t.key('Enter');
    expect(t.status()).toBe('Correct!');
    expect(t.q<HTMLElement>('.bones-free-card')?.dataset['status']).toBe('correct');
    expect(t.q('.bones-free-card .bones-free-status-icon svg')).not.toBeNull();
    expect(t.mistakeOutline()).toBe(0);
    expect(t.container.textContent ?? '').not.toMatch(/\bwrong\b/i);
  });

  it('keeps the lesson board and progress as they were', () => {
    const t = mount({ reduced: true });
    t.key('ArrowUp'); // the lesson board shows 1
    const boardName = () => t.q('canvas.bones-board-canvas')?.getAttribute('aria-label') ?? '';
    const before = boardName();
    const progress = () => t.q('[aria-label^="Progress"]')?.getAttribute('aria-label') ?? '';
    const progressBefore = progress();
    t.ask('go 1 3');
    t.key('ArrowUp');
    t.key('ArrowUp');
    t.key('Enter'); // correct for the free item
    t.button(FREE_TEXT.leave)?.click();
    expect(boardName()).toBe(before);
    expect(progress()).toBe(progressBefore);
  });
});

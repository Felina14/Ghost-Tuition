// A Look bar board screen with a generic fixture App (screens-look task 6 tests): a one-column counter judged by value, a three-step demonstration,
// a fake window with a frame queue and a clock the test moves, and a fake sound. The board screen is the abacus's own work view (true-skeleton task 4).
// No camera, microphone or network.
import { vi } from 'vitest';
import type { DemoStep } from '../../skeleton/demo/model';
import type { GateState } from '../../skeleton/gate/gate';
import type { AppRegistration } from '../../skeleton/shell/appRegistry';
import { createLessonMount } from '../../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../../skeleton/shell/shell';
import type { SoundOutput } from '../../skeleton/sound/output';
import type { SoundCueName } from '../../skeleton/sound/cues';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput, JsonValue } from '../../skeleton/types/judging';
import type { BoardState } from '../../apps/abacus/board/types';
import { boardStageArt } from '../../apps/abacus/work/index';
import type { Item, LessonManifest } from '../../skeleton/types/lesson';

const ACTIVE: GateState = { phase: 'Active' };
export const LABEL = 'Column 0';
const item: Item = { id: 'i0', label: 'Show 2', pass: { consecutiveCorrect: 3 }, target: { start: 0, answer: 2 } };
const manifest: LessonManifest = { id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['visible'], inputs: ['touch'], items: [item], levels: [{ id: 'L', items: ['i0'] }] };

const boardOf = (lower: 0 | 1 | 2 | 3 | 4, highlight: number | null = null): BoardState => ({ columns: [{ upper: 0, lower, value: lower, label: LABEL, short: '1s' }], inUse: 1, selected: null, highlight });
/** The demonstration: push one counter up, push another, then the board shows 2. */
export const DEMO_CAPTIONS = ['Push one up with your thumb', 'Push another up', 'Now it shows 2'] as const;
const demoSteps: readonly DemoStep[] = [
  { caption: DEMO_CAPTIONS[0], visual: { kind: 'board', board: boardOf(1, 0) } },
  { caption: DEMO_CAPTIONS[1], visual: { kind: 'board', board: boardOf(2, 0) } },
  { caption: DEMO_CAPTIONS[2], visual: { kind: 'board', board: boardOf(2) } },
];

export interface LookScreen {
  readonly container: HTMLElement;
  readonly mounted: LessonMount;
  /** Every input the Interpreter got, by kind. */
  readonly inputs: string[];
  readonly sounds: SoundCueName[];
  key(k: string): void;
  /** Moves the clock and runs the queued frames, `n` times `ms`. */
  frames(n: number, ms?: number): void;
  q<T extends Element = HTMLElement>(sel: string): T | null;
  bubble(): string;
  value(): string;
  boardName(): string;
  figure(): HTMLElement;
  teacher(): HTMLElement;
  check(): HTMLButtonElement;
}

export function mountLookScreen(o: { reduced?: boolean } = {}): LookScreen {
  const inputs: string[] = [];
  type S = { readonly value: number };
  const interpreter: Interpreter<S> = {
    eventTypes: ['done', 'unsure'],
    initial: () => ({ value: 0 }),
    step: (s, input: InterpreterInput) => {
      inputs.push(input.kind === 'key' ? `key:${input.key}` : input.kind);
      if (input.kind === 'context') return { state: { value: 0 }, events: [] };
      if (input.kind === 'attempt-end') return { state: s, events: [{ type: 'done', payload: { value: s.value } }] };
      if (input.kind !== 'key') return { state: s, events: [] };
      if (input.key === 'ArrowUp') return { state: { value: Math.min(4, s.value + 1) }, events: [] };
      if (input.key === 'ArrowDown') return { state: { value: Math.max(0, s.value - 1) }, events: [] };
      if (input.key === 'Enter') return { state: s, events: [{ type: 'done', payload: { value: s.value } }] };
      if (input.key === 'u') return { state: s, events: [{ type: 'unsure', payload: {} }] };
      return { state: s, events: [] };
    },
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: (s): JsonValue => ({ board: boardOf(s.value as 0 | 1 | 2 | 3 | 4) as unknown as JsonValue, live: { text: `Shows ${s.value}.` } }),
  };
  const onAppEvent = (e: AppEvent, it: Item | null): CheckResult | null => {
    if (e.type === 'unsure') return { status: 'uncertain' };
    if (e.type !== 'done') return null;
    const answer = (it?.target?.['answer'] as number | undefined) ?? -1;
    return e.payload['value'] === answer ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'off', bodyPart: LABEL, expected: String(answer), actual: String(e.payload['value']), hint: `Make it ${answer}` } };
  };
  let now = 0;
  let queue: ((t: number) => void)[] = [];
  const matchMedia = (q: string) => ({ matches: o.reduced === true && q.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined });
  const win = {
    requestAnimationFrame: (cb: (t: number) => void) => (queue.push(cb), queue.length), cancelAnimationFrame: () => undefined, devicePixelRatio: 1,
    setInterval: () => 1, clearInterval: () => undefined, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id),
    innerWidth: 1280, innerHeight: 720, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia,
  } as unknown as Window & typeof globalThis;
  const sounds: SoundCueName[] = [];
  let on = false;
  const sound: SoundOutput = { play: (n) => void (on && sounds.push(n)), playTone: () => undefined, setEnabled: (v) => void (on = v), enabled: () => on, close: () => undefined };
  const container = document.createElement('div');
  document.body.append(container);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, makeSound: () => sound });
  const registration = { interpreter, onAppEvent, stageArt: boardStageArt, demonstrate: (it: Item) => (it.id === 'i0' ? demoSteps : null) } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/fixture/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = build(ctx);
  mounted.start();
  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector(sel) as T | null;
  return {
    container,
    mounted,
    inputs,
    sounds,
    key: (k) => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })),
    frames(n, ms = 50) {
      for (let i = 0; i < n; i++) {
        now += ms;
        const run = queue;
        queue = [];
        run.forEach((cb) => cb(now));
      }
    },
    q,
    bubble: () => q('.bones-lean-bubble .bones-bubble-text')?.textContent ?? '',
    value: () => q('.bones-value-number')?.textContent ?? '',
    boardName: () => q('canvas.bones-board-canvas')?.getAttribute('aria-label') ?? '',
    figure: () => q('figure.bones-board') as HTMLElement,
    teacher: () => q('.bones-lean-teacher') as HTMLElement,
    check: () => q('.bones-look-check') as HTMLButtonElement,
  };
}

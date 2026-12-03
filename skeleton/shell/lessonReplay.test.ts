// @vitest-environment jsdom
// P121 (the generic additions of the examples spec, task 3): the `replay-demo` primary action, the `rattle` mistake pose and `WorkHost.tone`, on a generic fixture App.
// An App that supplies none of the options keeps the screen it has today. No App is imported. No camera, microphone or network.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEACHER_RATTLE_MS } from '../constants';
import type { GateState } from '../gate/gate';
import type { StageChrome, WorkHost, WorkState } from '../stage/art';
import type { SoundOutput } from '../sound/output';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

const ACTIVE: GateState = { phase: 'Active' };
const item: Item = { id: 'i0', label: 'Pick two', pass: { consecutiveCorrect: 3 }, target: { answer: 2 } };
const manifest: LessonManifest = { id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['a'], inputs: ['touch'], items: [item], levels: [{ id: 'L', items: ['i0'] }] };
const STEPS = [{ caption: 'First', visual: { n: 1 } }, { caption: 'Second', visual: { n: 2 } }, { caption: 'Third', visual: { n: 3 } }];

interface Fixture {
  readonly container: HTMLElement;
  readonly mounted: LessonMount;
  readonly inputs: string[];
  readonly steps: (string | null)[];
  readonly states: WorkState[];
  readonly tones: [number, number][];
  readonly host: () => WorkHost;
  frames(n: number, ms?: number): void;
  q<T extends Element = HTMLElement>(sel: string): T | null;
  primary(): HTMLElement;
  teacher(): HTMLElement;
  key(k: string, target?: Element): void;
}

function mountFixture(o: { chrome?: StageChrome; reduced?: boolean; infoSheet?: string } = {}): Fixture {
  const inputs: string[] = [];
  const steps: (string | null)[] = [];
  const states: WorkState[] = [];
  const tones: [number, number][] = [];
  let hostRef: WorkHost | null = null;
  type S = { readonly value: number };
  const interpreter: Interpreter<S> = {
    eventTypes: ['pick'],
    initial: () => ({ value: 0 }),
    step: (s, input: InterpreterInput) => {
      inputs.push(input.kind === 'key' ? `key:${input.key}` : input.kind);
      if (input.kind === 'key' && (input.key === '1' || input.key === '2')) return { state: { value: Number(input.key) }, events: [{ type: 'pick', payload: { value: Number(input.key) } }] };
      return { state: s, events: [] };
    },
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: (s) => ({ value: s.value }),
  };
  const onAppEvent = (e: AppEvent, it: Item | null): CheckResult | null => {
    if (e.type !== 'pick') return null;
    const answer = it?.target?.['answer'];
    return e.payload['value'] === answer ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'off', bodyPart: 'part-2', expected: String(answer), actual: String(e.payload['value']), hint: 'Try 2.' } };
  };
  let now = 0;
  let queue: ((t: number) => void)[] = [];
  const matchMedia = (q: string) => ({ matches: o.reduced === true && q.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined });
  const win = {
    requestAnimationFrame: (cb: (t: number) => void) => (queue.push(cb), queue.length), cancelAnimationFrame: () => undefined, devicePixelRatio: 1,
    setInterval: () => 1, clearInterval: () => undefined, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id),
    innerWidth: 1280, innerHeight: 720, crypto: { randomUUID: () => 'id' }, Blob, matchMedia,
  } as unknown as Window & typeof globalThis;
  let on = false;
  const sound: SoundOutput = { play: () => undefined, playTone: (f, d) => void (on && tones.push([f, d])), setEnabled: (v) => void (on = v), enabled: () => on, close: () => undefined };
  const container = document.createElement('div');
  document.body.append(container);
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, makeSound: () => sound });
  const registration = {
    interpreter,
    onAppEvent,
    demonstrate: () => STEPS,
    stageArt: {
      chrome: o.chrome ?? { primary: { label: 'Check', action: 'end-attempt' } },
      mountWork: (host: WorkHost) => {
        hostRef = host;
        return { update: (s: WorkState) => void states.push(s), showStep: (step: { caption: string } | null) => void steps.push(step?.caption ?? null), destroy: () => undefined };
      },
    },
  } as unknown as AppRegistration;
  const shown: LessonManifest = o.infoSheet === undefined ? manifest : { ...manifest, infoSheet: o.infoSheet };
  const ctx: LessonMountContext = { app: { id: manifest.id, title: manifest.title, description: 'd', manifest: shown, path: '/apps/fixture/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = build(ctx);
  mounted.start();
  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector(sel) as T | null;
  return {
    container, mounted, inputs, steps, states, tones,
    host: () => hostRef as WorkHost,
    frames(n, ms = 500) {
      for (let i = 0; i < n; i++) {
        now += ms;
        const run = queue;
        queue = [];
        run.forEach((cb) => cb(now));
      }
    },
    q,
    primary: () => q('.bones-primary-action') as HTMLElement,
    teacher: () => q('.bones-lean-teacher') as HTMLElement,
    key: (k, target) => void (target ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })),
  };
}

let current: Fixture | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  current?.mounted.unmount();
  current = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const REPLAY: StageChrome = { primary: { label: 'Show again', action: 'replay-demo' }, mistakePose: 'rattle', sound: true };
const mountWith = (chrome?: StageChrome, reduced = false, infoSheet?: string): Fixture => (current = mountFixture({ ...(chrome ? { chrome } : {}), reduced, ...(infoSheet !== undefined ? { infoSheet } : {}) }));

describe('P121: the replay-demo primary action', () => {
  it('is the one primary button, with the App\'s label, and the bubble has no second replay button', () => {
    const f = mountWith(REPLAY);
    expect(f.container.querySelectorAll('.bones-primary-action')).toHaveLength(1);
    expect(f.primary().textContent).toContain('Show again');
    expect(f.primary().dataset['action']).toBe('replay');
    expect(f.q('.bones-replay')).toBeNull();
  });

  it('is disabled with a reason in words while the demonstration plays, and enabled once it is over', () => {
    const f = mountWith(REPLAY);
    f.frames(1);
    expect(f.primary().getAttribute('aria-disabled')).toBe('true');
    expect(f.primary().title).toMatch(/showing you/i);
    expect(f.primary().textContent).toMatch(/showing you/i); // the reason is also in the button's own text for screen readers
    f.frames(20);
    expect(f.primary().getAttribute('aria-disabled')).toBe('false');
    expect(f.primary().title).toBe('');
  });

  it('plays the demonstration again from the first step, and moves focus to the named work area, which is not a button', () => {
    const f = mountWith(REPLAY);
    f.frames(20);
    f.steps.length = 0;
    (f.primary() as HTMLButtonElement).click();
    expect(f.steps[0]).toBe('First');
    expect(f.primary().getAttribute('aria-disabled')).toBe('true');
    const work = f.host().element;
    expect(document.activeElement).toBe(work);
    expect(work.tagName).not.toBe('BUTTON');
    expect(work.getAttribute('aria-label')).toBe('Fixture');
    expect(work.getAttribute('tabindex')).toBe('-1');
  });

  it('does nothing when it is pressed while disabled', () => {
    const f = mountWith(REPLAY);
    f.frames(1);
    f.steps.length = 0;
    (f.primary() as HTMLButtonElement).click();
    expect(f.steps).toEqual([]);
    expect(document.activeElement).not.toBe(f.host().element);
  });

  it('keeps the keys working after it was pressed: a key typed with focus on the work reaches the Interpreter', () => {
    const f = mountWith(REPLAY);
    f.frames(20);
    (f.primary() as HTMLButtonElement).click();
    f.inputs.length = 0;
    f.key('2', document.activeElement as Element);
    expect(f.inputs).toContain('key:2');
  });

  it('opens the recap at the end of the lesson, like the other primary action', () => {
    const f = mountWith(REPLAY);
    f.frames(20);
    for (let i = 0; i < 3; i++) {
      f.key('2');
      f.frames(4, 500);
      vi.advanceTimersByTime(2000);
      f.frames(20);
    }
    expect(f.primary().dataset['action']).toBe('recap');
  });
});

describe('P121: the mistake pose', () => {
  const wrong = (f: Fixture): void => {
    f.frames(20);
    f.key('1');
  };

  it('rattle: the teacher takes the rattle pose, and it goes after TEACHER_RATTLE_MS', () => {
    const f = mountWith(REPLAY);
    wrong(f);
    expect(f.teacher().classList.contains('bones-pose--rattle')).toBe(true);
    expect(f.teacher().classList.contains('bones-pose--tilt')).toBe(false);
    vi.advanceTimersByTime(TEACHER_RATTLE_MS - 1);
    expect(f.teacher().classList.contains('bones-pose--rattle')).toBe(true);
    vi.advanceTimersByTime(2);
    expect(f.teacher().classList.contains('bones-pose--rattle')).toBe(false);
  });

  it('default: a screen that asks for no pose tilts, as every screen does today, and a correct result still nods', () => {
    const f = mountWith();
    wrong(f);
    expect(f.teacher().classList.contains('bones-pose--tilt')).toBe(true);
    expect(f.teacher().classList.contains('bones-pose--rattle')).toBe(false);
    vi.advanceTimersByTime(700);
    f.key('2');
    expect(f.teacher().classList.contains('bones-pose--nod')).toBe(true);
  });

  it('a correct result with the rattle chrome nods, and the rattle never follows a correct result', () => {
    const f = mountWith(REPLAY);
    f.frames(20);
    f.key('2');
    expect(f.teacher().classList.contains('bones-pose--nod')).toBe(true);
    expect(f.teacher().classList.contains('bones-pose--rattle')).toBe(false);
  });

  it('the stylesheet shows the rattle as a still pose, and moves only with motion on', () => {
    const css = readFileSync(join(import.meta.dirname, '../ui/look.css'), 'utf8');
    expect(css).toMatch(/\.bones-pose--rattle > svg \{\s*transform: rotate\(-8deg\);/);
    const animation = css.match(/html\[data-motion='on'\][^{]*bones-pose--rattle[^{]*\{\s*animation: bones-look-rattle/);
    expect(animation).not.toBeNull();
    // The only animation of the rattle is in the motion gate.
    const outside = css.split(/@media \(prefers-reduced-motion: no-preference\)/)[0] as string;
    expect(outside).not.toMatch(/bones-look-rattle/);
  });
});

describe('P121: WorkHost.tone', () => {
  it('asks the sound output for the tone while the sound is on, and for none after the learner turns it off', () => {
    const f = mountWith(REPLAY);
    f.host().tone(440, 300);
    expect(f.tones).toEqual([[440, 300]]);
    const toggle = f.container.querySelector('button[data-control="sound"]') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    toggle?.click();
    f.host().tone(523, 300);
    expect(f.tones).toEqual([[440, 300]]);
  });

  it('is safe on a screen whose chrome does not ask for sound', () => {
    const f = mountWith({ primary: { label: 'Check', action: 'end-attempt' } });
    expect(() => f.host().tone(440, 300)).not.toThrow();
    expect(f.tones).toEqual([]);
  });
});

describe('P121: an App that supplies none of the new options keeps today\'s screen', () => {
  it('has the bubble\'s replay button, a check action and the tilt pose', () => {
    const f = mountWith();
    expect(f.primary().dataset['action']).toBe('check');
    expect(f.primary().textContent).toContain('Check');
    expect(f.q('.bones-replay')).not.toBeNull();
    expect(f.host().element.getAttribute('tabindex')).toBeNull();
    expect(f.host().element.getAttribute('role')).toBeNull();
    expect(f.host().element.getAttribute('aria-label')).toBeNull();
  });
});

describe('the manifest\'s infoSheet text', () => {
  it('is in the info sheet of a screen with chrome, first in its section, and the sheet is closed at rest', () => {
    const f = mountWith(REPLAY, false, '  Press the keys 1 and 2. A practice line.  ');
    const sheet = f.q('dialog.bones-sheet') as HTMLDialogElement;
    expect(sheet.hasAttribute('open')).toBe(false);
    const paragraphs = [...sheet.querySelectorAll('.bones-sheet-section p')].map((p) => p.textContent);
    expect(paragraphs[0]).toBe('Press the keys 1 and 2. A practice line.');
    expect(f.container.querySelectorAll('.bones-sheet-section p')).toHaveLength(paragraphs.length);
  });

  it('adds nothing when the manifest has none', () => {
    const f = mountWith(REPLAY);
    expect([...f.container.querySelectorAll('dialog.bones-sheet .bones-sheet-section > p')]).toHaveLength(0);
  });
});

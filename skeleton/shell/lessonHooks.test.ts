// @vitest-environment jsdom
// true-skeleton P99 (Req 4.5, 4.7, 4.9): the three generic hooks of the lesson screen, with a generic fixture App. `StageArt.layout` places the slots,
// `StageArt.chrome` names the primary action and asks for Tools tray rows, and the work state and view carry what to display, the part to mark, the celebration,
// the step on show and a nudge. An App that supplies none of them sees the screen it has today. No App is imported; no camera, microphone or network.
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMotionStore } from '../ambient/motion';
import { setDiagnosticSink } from '../diagnostic';
import type { GateState } from '../gate/gate';
import type { Rect } from '../stage/rect';
import type { StageArt, StageLayout, StageTrayRow, WorkHost, WorkState, WorkView } from '../stage/art';
import type { DemoStep } from '../demo/model';
import type { AppEvent, Interpreter, InterpreterInput } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

const ACTIVE: GateState = { phase: 'Active' };
const manifest: LessonManifest = {
  id: 'hooks', title: 'Hooks', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['easy'], keyHints: ['U: one more'],
  items: [{ id: 'one', label: 'One', pass: { consecutiveCorrect: 2 }, target: { goal: 3 } }],
  levels: [{ id: 'L', items: ['one'] }],
};

/** A fixture: `u` counts up; the end of an attempt says what the count is; three is right, anything else is a mistake about "the count". */
interface S { readonly n: number; readonly seen: readonly string[] }
const fixture: Interpreter<S> = {
  eventTypes: ['answer'],
  initial: () => ({ n: 0, seen: [] }),
  step: (s, i: InterpreterInput) => {
    const seen = [...s.seen, i.kind === 'key' ? `key:${i.key}` : i.kind === 'transcript' ? `transcript:${i.transcript.text}` : i.kind];
    if (i.kind === 'key' && i.key === 'u') return { state: { n: s.n + 1, seen }, events: [] };
    if (i.kind === 'attempt-end') return { state: { ...s, seen }, events: [{ type: 'answer', payload: { n: s.n } } satisfies AppEvent] };
    return { state: { ...s, seen }, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: (s) => ({ n: s.n, seen: [...s.seen] }),
};
const onAppEvent = (e: AppEvent) =>
  e.type !== 'answer' ? null : e.payload['n'] === 3 ? ({ status: 'correct' } as const) : ({ status: 'mistake', mistake: { code: 'count', bodyPart: 'the count', expected: '3', actual: String(e.payload['n']), hint: 'Count again' } } as const);

const fakeWindow = (vw = 1280, vh = 720): Window & typeof globalThis =>
  ({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, innerWidth: vw, innerHeight: vh, crypto: { randomUUID: () => 'id' }, matchMedia: undefined, Blob }) as unknown as Window & typeof globalThis;

let mounts: LessonMount[] = [];
let lines: string[] = [];
let restore: ReturnType<typeof setDiagnosticSink>;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  lines = [];
  restore = setDiagnosticSink((l) => void lines.push(l));
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  setDiagnosticSink(restore);
  vi.restoreAllMocks();
});

/** A recording work view: every state it was given, every call to its optional parts, and the host it was mounted with. */
function recordingView(parts: { nudge?: boolean; showStep?: boolean; readout?: () => string | null } = {}) {
  const states: WorkState[] = [];
  const nudges: string[] = [];
  const steps: (string | null)[] = [];
  const sizes: [number, number][] = [];
  let host: WorkHost | null = null;
  const mountWork = (h: WorkHost): WorkView => {
    host = h;
    return {
      update: (s) => void states.push(s),
      resize: (w, hh) => void sizes.push([w, hh]),
      ...(parts.nudge ? { nudge: (p: string) => void nudges.push(p) } : {}),
      ...(parts.showStep ? { showStep: (st: DemoStep | null) => void steps.push(st?.caption ?? null) } : {}),
      ...(parts.readout ? { readout: parts.readout } : {}),
      destroy: () => undefined,
    };
  };
  return { mountWork, states, nudges, steps, sizes, host: () => host as unknown as WorkHost };
}

function mount(art: StageArt, o: { vw?: number; vh?: number; motionOff?: boolean; demonstrate?: AppRegistration['demonstrate'] } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const motion = o.motionOff ? createMotionStore({ reduced: false }) : undefined;
  motion?.setUser(false);
  const build = createLessonMount({ win: fakeWindow(o.vw, o.vh), doc: document, clock: { now: () => 0 } });
  const ctx: LessonMountContext = {
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/hooks/lesson.json' },
    registration: { interpreter: fixture as never, onAppEvent, stageArt: art, ...(o.demonstrate ? { demonstrate: o.demonstrate } : {}) } as AppRegistration,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
    ...(motion ? { motion } : {}),
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const q = <T extends Element>(sel: string): T | null => container.querySelector<T>(sel);
  return { container, q, mounted: m };
}

const rectOf = (el: HTMLElement | null): Rect => ({ x: parseFloat(el?.style.left ?? ''), y: parseFloat(el?.style.top ?? ''), w: parseFloat(el?.style.width ?? ''), h: parseFloat(el?.style.height ?? '') });
const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const primary = (t: ReturnType<typeof mount>): HTMLButtonElement => t.q<HTMLButtonElement>('.bones-primary-action') as HTMLButtonElement;

/** A layout made from the viewport alone: five bands, so every rectangle is different and inside the viewport. */
function bandLayout(vw: number, vh: number): StageLayout {
  const band = (i: number, of: number): Rect => ({ x: Math.round((vw * i) / of), y: Math.round(vh / 10), w: Math.round(vw / of), h: Math.round(vh / 2) });
  return {
    slots: { bar: { x: 0, y: 0, w: vw, h: 40 }, work: band(0, 5), teacher: band(1, 5), bubble: band(2, 5), action: band(3, 5), tray: band(4, 5), side: { x: 0, y: vh - 50, w: vw, h: 50 } },
    keepOut: [band(0, 5)],
    bubbleFontPx: 22,
    workSize: { w: Math.round(vw / 5), h: Math.round(vh / 2) },
  };
}

describe('P99 hook (a): StageArt.layout', () => {
  it('property: for any viewport the slots go where the layout says, and the work view gets the work size', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 2400 }), fc.integer({ min: 480, max: 1600 }), (vw, vh) => {
        const view = recordingView();
        const t = mount({ mountWork: view.mountWork, layout: ({ vw: w, vh: h }) => bandLayout(w, h) }, { vw, vh });
        const want = bandLayout(vw, vh).slots;
        expect(rectOf(t.q('.bones-lean-bar'))).toEqual(want.bar);
        expect(rectOf(t.q('.bones-lean-work'))).toEqual(want.work);
        expect(rectOf(t.q('.bones-lean-teacher'))).toEqual(want.teacher);
        expect(rectOf(t.q('.bones-lean-bubble'))).toEqual(want.bubble);
        expect(rectOf(t.q('.bones-lean-action'))).toEqual(want.action);
        expect(view.sizes.at(-1)).toEqual([Math.round(vw / 5), Math.round(vh / 2)]);
        mounts.pop()?.unmount();
        document.body.innerHTML = '';
      }),
      { numRuns: 100 },
    );
  });

  it('is given the bubble text, so it can make room for it', () => {
    const texts: string[] = [];
    mount({ mountWork: recordingView().mountWork, layout: (i) => (texts.push(i.bubbleText), bandLayout(i.vw, i.vh)) });
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((x) => typeof x === 'string')).toBe(true);
  });

  it('a layout that throws, or gives a rectangle that is not finite, is reported once and the lean layout is used', () => {
    for (const bad of [() => { throw new Error('boom'); }, (i: { vw: number; vh: number }) => ({ ...bandLayout(i.vw, i.vh), slots: { ...bandLayout(i.vw, i.vh).slots, work: { x: Number.NaN, y: 0, w: 1, h: 1 } } })]) {
      lines = [];
      const view = recordingView();
      const t = mount({ mountWork: view.mountWork, layout: bad as StageArt['layout'] });
      window.dispatchEvent(new Event('resize'));
      expect(lines.filter((l) => l.includes('screen layout'))).toHaveLength(1);
      expect(t.q<HTMLElement>('.bones-lean-work')?.style.left).toBe('');
      expect(view.sizes.length).toBeGreaterThan(0); // the lean layout still sizes the work
    }
  });
});

describe('P99 hook (b): StageArt.chrome', () => {
  const ROWS: readonly StageTrayRow[] = ['pause', 'motion', 'keys', 'demo-controls', 'retry'];

  it('property: the tray holds exactly the rows asked for (pause, keys, retry) on top of its own, and keeps its rules', () => {
    fc.assert(
      fc.property(fc.subarray([...ROWS]), (rows) => {
        const t = mount({ mountWork: recordingView().mountWork, chrome: { trayRows: rows } });
        const tools = [...t.container.querySelectorAll<HTMLElement>('.bones-tool')].map((el) => el.dataset['tool']);
        expect(tools.includes('pause')).toBe(rows.includes('pause'));
        expect(tools.includes('keys')).toBe(rows.includes('keys'));
        expect(tools.includes('retry')).toBe(rows.includes('retry'));
        expect(tools).toContain('demo-controls'); // always a row (unless minimalChrome), whether asked for or not
        expect(new Set(tools).size).toBe(tools.length); // no row twice
        // Pause is in the top bar exactly when it is not a tray row.
        expect(t.q('.bones-lean-bar [data-control="pause"]') !== null).toBe(!rows.includes('pause'));
        // The tray rules: collapsed, labelled toggle pointing at its panel, Esc closes and gives focus back.
        const toggle = t.q<HTMLButtonElement>('button[aria-controls]') as HTMLButtonElement;
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).not.toBeNull();
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(toggle);
        mounts.pop()?.unmount();
        document.body.innerHTML = '';
      }),
      { numRuns: 100 },
    );
  });

  it('makes the top bar icon-only, and the primary action the App names, which ends the attempt', () => {
    const view = recordingView();
    const t = mount({ mountWork: view.mountWork, chrome: { iconOnlyBar: true, primary: { label: 'Count it', action: 'end-attempt' } } });
    expect(t.q('.bones-topbar--icons')).not.toBeNull();
    expect(primary(t).textContent).toContain('Count it');
    expect(primary(t).getAttribute('aria-disabled')).toBe('false');
    primary(t).click();
    const seen = (view.states.at(-1)?.committed as { seen: string[] }).seen;
    expect(seen).toContain('attempt-end');
  });
});

describe('P99 hook (c): the display fields of the work state and view', () => {
  const chrome = { primary: { label: 'Check', action: 'end-attempt' as const } };

  it('starts with nothing to display, no mark and no celebration', () => {
    const view = recordingView();
    mount({ mountWork: view.mountWork, chrome });
    expect(view.states.at(-1)).toMatchObject({ display: null, mark: null, celebrate: false });
  });

  it('a mistake marks the part it names and nudges it when motion is allowed; with motion off there is no nudge', () => {
    for (const motionOff of [false, true]) {
      const view = recordingView({ nudge: true });
      const t = mount({ mountWork: view.mountWork, chrome }, { motionOff });
      primary(t).click(); // count 0: a mistake about "the count"
      expect(view.states.at(-1)?.mark).toBe('the count');
      expect(view.nudges).toEqual(motionOff ? [] : ['the count']);
      mounts.pop()?.unmount();
    }
  });

  it('a right answer celebrates and holds what was right as the display', () => {
    const view = recordingView();
    const t = mount({ mountWork: view.mountWork, chrome });
    key('u');
    key('u');
    key('u');
    primary(t).click();
    const last = view.states.at(-1) as WorkState;
    expect(last.celebrate).toBe(true);
    expect((last.display as { n: number }).n).toBe(3);
  });

  it('shows each demonstration step through showStep, puts it in display, and null once a key stops it', () => {
    const view = recordingView({ showStep: true });
    const demonstrate = (): readonly DemoStep[] => [{ caption: 'First', visual: { at: 1 } }, { caption: 'Second', visual: { at: 2 } }];
    mount({ mountWork: view.mountWork, chrome }, { demonstrate });
    // With no reduced motion the demonstration starts by itself; its first step is on show.
    expect(view.steps[0]).toBe('First');
    expect(view.states.at(-1)?.display).toEqual({ at: 1 });
    key('x'); // any key stops the demonstration and the work is the learner's again
    expect(view.steps.at(-1)).toBeNull();
    expect(view.states.at(-1)?.display).toBeNull();
  });

  it('says the work view\'s readout politely when it changes', () => {
    let n = 0;
    const view = recordingView({ readout: () => `Count ${n}` });
    const t = mount({ mountWork: view.mountWork, chrome });
    n = 1;
    key('u');
    expect(t.container.textContent).toContain('Count 1');
  });

  it('WorkHost.input delivers keys, strokes, typed answers and the end of an attempt as the lesson\'s own controls would', () => {
    const view = recordingView();
    mount({ mountWork: view.mountWork });
    const host = view.host();
    host.input({ kind: 'key', t: 0, key: 'u' });
    host.input({ kind: 'transcript', t: 0, transcript: { text: '3', language: 'en-US', source: 'typed', timestamp: 0 } });
    host.input({ kind: 'attempt-end', t: 0 });
    const seen = (view.states.at(-1)?.committed as { seen: string[] }).seen;
    expect(seen).toEqual(expect.arrayContaining(['key:u', 'transcript:3', 'attempt-end']));
  });
});

describe('P99: an App that supplies none of the hooks sees the screen it has today', () => {
  it('lean chrome: no Look bar class, no icon-only bar, Pause in the top bar, the lean primary action, and plain work states', () => {
    const view = recordingView();
    const t = mount({ mountWork: view.mountWork });
    expect(t.q('.bones-lean--look')).toBeNull();
    expect(t.q('.bones-topbar--icons')).toBeNull();
    expect([...t.container.querySelectorAll('.bones-tool')].map((el) => (el as HTMLElement).dataset['tool'])).not.toContain('pause');
    expect(t.q('.bones-lean-bar [data-control="pause"]')).not.toBeNull();
    expect(primary(t).textContent).not.toContain('Check');
    expect(t.q<HTMLElement>('.bones-lean-work')?.style.left).toBe('');
    primary(t).click();
    expect(view.states.every((s) => s.display === null && s.celebrate === false)).toBe(true);
    expect(lines).toEqual([]);
  });
});

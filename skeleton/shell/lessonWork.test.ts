// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { WorkHost, WorkState } from '../stage/art';
import type { AppEvent, Interpreter, InterpreterInput } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';
import { setDiagnosticSink } from '../diagnostic';

// photo-run task 7: the generic work-view hook (`stageArt.mountWork`) and the `tick` and `context` inputs, with a generic fixture Interpreter.
// No App is imported. No camera, microphone or network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const manifest: LessonManifest = {
  id: 'game', title: 'Game', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['easy', 'hard'],
  items: [{ id: 'one', label: 'One', pass: { consecutiveCorrect: 1 }, target: { goal: 3 } }, { id: 'two', label: 'Two', pass: { consecutiveCorrect: 1 }, target: { goal: 2 } }],
  levels: [{ id: 'L', items: ['one', 'two'] }],
};

/** A fixture game: it counts ticks and says `won` when the count reaches the item's goal, learnt from the context input. */
interface S { readonly goal: number; readonly ticks: number; readonly level: string; readonly inputs: readonly string[] }
const fixture: Interpreter<S> = {
  eventTypes: ['won'],
  initial: () => ({ goal: 99, ticks: 0, level: '', inputs: [] }),
  step: (s, i: InterpreterInput) => {
    const inputs = [...s.inputs, i.kind === 'key' ? `key:${i.key}` : i.kind];
    if (i.kind === 'context') return { state: { ...s, goal: Number((i.target as { goal?: number }).goal ?? 99), level: i.supportLevel, ticks: 0, inputs }, events: [] };
    if (i.kind === 'tick') {
      const ticks = s.ticks + 1;
      const events: AppEvent[] = ticks === s.goal ? [{ type: 'won', payload: { dt: i.dt } }] : [];
      return { state: { ...s, ticks, inputs }, events };
    }
    return { state: { ...s, inputs }, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => ({ ...s, ticks: 0 }),
  committed: (s) => ({ ticks: s.ticks, goal: s.goal }),
};

const fakeWindow = (): Window & typeof globalThis =>
  ({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, matchMedia: undefined, Blob }) as unknown as Window & typeof globalThis;

let mounts: LessonMount[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function mount(reg: Partial<AppRegistration>, gate: () => GateState = () => ACTIVE) {
  const container = document.createElement('div');
  document.body.append(container);
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/game/lesson.json' },
    registration: { interpreter: fixture as never, onAppEvent: (e) => (e.type === 'won' ? { status: 'correct' } : null), ...reg } as AppRegistration,
    camera: false,
    container,
    gateState: gate,
    newSession: () => undefined,
  };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  return { container, itemLine: () => container.querySelector('.bones-item-line')?.textContent ?? '' };
}

describe('the work-view hook (stageArt.mountWork)', () => {
  it('mounts the App\'s view in place of the touch canvas, the stroke controls and the typed answer, and gives it a host element', () => {
    let host: WorkHost | null = null;
    const t = mount({ stageArt: { mountWork: (h) => ((host = h), { update: () => undefined, destroy: () => undefined }) } });
    expect(host).not.toBeNull();
    expect(t.container.contains((host as unknown as WorkHost).element)).toBe(true);
    expect(t.container.querySelector('canvas.bones-touch-canvas')).toBeNull();
    expect([...t.container.querySelectorAll('button')].some((b) => b.textContent === 'Done')).toBe(false);
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).toBeNull();
  });

  it('keeps the touch canvas for an App with no work view', () => {
    const t = mount({});
    expect(t.container.querySelector('canvas.bones-touch-canvas')).not.toBeNull();
  });

  it('updates the view with the commit, the item, the support level and the pause, whenever the lesson changes', () => {
    const seen: WorkState[] = [];
    let host: WorkHost | null = null;
    mount({ stageArt: { mountWork: (h) => ((host = h), { update: (s) => void seen.push(s), destroy: () => undefined }) } });
    expect(seen.at(-1)).toMatchObject({ item: { id: 'one', target: { goal: 3 } }, supportLevel: 'easy', paused: false });
    (host as unknown as WorkHost).context();
    expect(seen.at(-1)?.committed).toEqual({ ticks: 0, goal: 3 });
  });

  it('gives the Interpreter the context, the ticks and the keys from the host, and a result from its events ends the item', () => {
    let host: WorkHost | null = null;
    const t = mount({ stageArt: { mountWork: (h) => ((host = h), { update: () => undefined, destroy: () => undefined }) } });
    const h = host as unknown as WorkHost;
    h.context();
    h.press('ArrowLeft');
    h.tick(0.02);
    h.tick(0.02);
    expect(t.itemLine()).toBe('Now practising: One');
    h.tick(0.02);
    expect(t.itemLine()).toBe('Now practising: Two');
  });

  it('delivers no tick and no key while the lesson is paused, and says so to the view', () => {
    let host: WorkHost | null = null;
    const seen: WorkState[] = [];
    let gate = ACTIVE;
    const t = mount({ stageArt: { mountWork: (h) => ((host = h), { update: (s) => void seen.push(s), destroy: () => undefined }) } }, () => gate);
    const h = host as unknown as WorkHost;
    h.context();
    gate = PAUSED;
    for (let i = 0; i < 5; i++) h.tick(0.02);
    h.press('ArrowLeft');
    expect(t.itemLine()).toBe('Now practising: One');
    gate = ACTIVE;
    h.tick(0.02);
    h.tick(0.02);
    h.tick(0.02);
    expect(t.itemLine()).toBe('Now practising: Two');
  });

  it('ignores a tick that is not a number', () => {
    let host: WorkHost | null = null;
    const t = mount({ stageArt: { mountWork: (h) => ((host = h), { update: () => undefined, destroy: () => undefined }) } });
    const h = host as unknown as WorkHost;
    h.context();
    for (let i = 0; i < 5; i++) h.tick(NaN);
    expect(t.itemLine()).toBe('Now practising: One');
  });

  it('reports a view that throws when mounted or updated, once, and the lesson goes on', () => {
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => void lines.push(l));
    try {
      mount({ stageArt: { mountWork: () => { throw new Error('boom'); } } });
      expect(lines.some((l) => l.includes('work view threw while it was mounted'))).toBe(true);
      lines.length = 0;
      let host: WorkHost | null = null;
      mount({ stageArt: { mountWork: (h) => ((host = h), { update: () => { throw new Error('bad'); }, destroy: () => undefined }) } });
      (host as unknown as WorkHost).context();
      (host as unknown as WorkHost).tick(0.1);
      expect(lines.filter((l) => l.includes('work view threw while it was updated'))).toHaveLength(1);
    } finally {
      setDiagnosticSink(prev);
    }
  });

  it('destroys the view when the lesson is left', () => {
    let destroyed = 0;
    mount({ stageArt: { mountWork: () => ({ update: () => undefined, destroy: () => void destroyed++ }) } });
    mounts.forEach((m) => m.unmount());
    mounts = [];
    expect(destroyed).toBe(1);
  });
});

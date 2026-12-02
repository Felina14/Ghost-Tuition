// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAND_NOTICE_MS } from '../constants';
import type { GateState } from '../gate/gate';
import type { LandmarkFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest, StepContext } from '../types/lesson';
import { PAUSE_BANNER_COPY, TRACKING_REASSURANCE } from '../ui/components/banner';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// The lesson screen with an Item picture, a readout, the App's own lines and the lost-hand notices (app-braille task 9.1 to 9.5). Fake window and a fixture Interpreter.
// Fixtures use made-up ids, parts and keys.

const REQUIRED: RequiredPartName[] = ['leftHand', 'rightHand'];
const ACTIVE: GateState = { phase: 'Active', required: REQUIRED, nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };

const shape = (id: string, on: boolean, part: string) => ({ id, kind: 'dot' as const, x: id === 's1' ? 0.3 : 0.7, y: 0.4, label: id.toUpperCase(), part, on });
const item = (id: string): Item => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 1 },
  illustration: { caption: `Picture of ${id}`, shapes: [shape('s1', true, 'part x'), shape('s2', false, 'part y')] },
  steps: [
    { slot: 'event', label: 'Do', prompt: `Manifest line for ${id}`, commit: true },
    { slot: 'transcript', label: 'Say', accepts: ['event'] },
  ],
});
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'lines-app',
  title: 'Lines app',
  description: 'd',
  order: 0,
  landmarkers: ['hands'],
  normalisation: 'hand',
  requiredHands: ['left', 'right'],
  supportLevels: ['guided', 'unguided'],
  keys: ['a', 'b', 'r'],
  readout: { title: 'Fingers', rows: [{ id: 'r1', label: 'First finger', part: 'part x' }, { id: 'r2', label: 'Second finger', part: 'part y' }] },
  items: [item('i0'), item('i1')],
  levels: [{ id: 'L', items: ['i0', 'i1'] }],
  ...over,
});

type State = { readonly down: readonly string[] };
const interpreter: Interpreter<State> = {
  eventTypes: ['ev', 'repeat'],
  initial: () => ({ down: [] }),
  step: (s, i: InterpreterInput) => {
    if (i.kind === 'key-up') return { state: { down: s.down.filter((k) => k !== i.key) }, events: [] };
    if (i.kind !== 'key') return { state: s, events: [] };
    if (i.key === 'a') return { state: { down: [...s.down, 'a'] }, events: [{ type: 'ev', payload: { n: 1 } }] };
    if (i.key === 'b') return { state: { down: [...s.down, 'b'] }, events: [{ type: 'ev', payload: { n: 2 } }] };
    if (i.key === 'r') return { state: s, events: [{ type: 'repeat', payload: {} }] };
    return { state: s, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: () => null,
  indicators: (s) => ({ r1: s.down.includes('a'), r2: s.down.includes('b') }),
};
/** n 1 is right and n 2 is a mistake that names the part of the second picture dot. */
const onAppEvent = (event: AppEvent): CheckResult | null =>
  event.type !== 'ev' ? null : event.payload['n'] === 1 ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'c', bodyPart: 'part y', expected: 'e', actual: 'a', hint: 'h' } };

function fakeWindow() {
  return {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    matchMedia: undefined,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
  } as unknown as Window & typeof globalThis;
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

interface Lines {
  readonly promptFor?: (i: Item, c: StepContext) => string | null;
  readonly noticeFor?: (e: AppEvent, i: Item | null, c?: StepContext) => string | null;
}
function mount(o: { manifest?: LessonManifest; lines?: Lines; gate?: () => GateState; withInterpreterIndicators?: boolean } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const m = o.manifest ?? manifest();
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  let gate = ACTIVE;
  const registration = {
    interpreter: o.withInterpreterIndicators === false ? ({ ...interpreter, indicators: undefined } as unknown as Interpreter<State>) : interpreter,
    onAppEvent,
    ...(o.lines ?? {}),
  } as unknown as AppRegistration;
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration,
    camera: false,
    container,
    gateState: o.gate ?? (() => gate),
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const key = (type: 'keydown' | 'keyup', k: string): void => void document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
  const q = <T extends Element>(sel: string): T | null => container.querySelector<T>(sel);
  const frame = (t: number, over: Partial<Record<RequiredPartName, boolean>> = {}, flags?: LandmarkFrame['handFlags']): LandmarkFrame => {
    const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((p) => [p, { detected: over[p] ?? true, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
    return { t, aspect: 1, confidence: 1, lowConfidence: false, parts, ...(flags ? { handFlags: flags } : {}) };
  };
  return { container, mounted, key, q, frame, setGate: (g: GateState) => void (gate = g) };
}

describe('the Item picture and the readout in the lesson (G3, G4)', () => {
  it('draws the current Item\'s picture in the Demo_Panel, and the readout rows in the "You" panel, all up at the start', () => {
    const t = mount();
    expect(t.q('.bones-demo-panel .bones-illus')?.hasAttribute('hidden')).toBe(false);
    expect(t.q('.bones-demo-panel .bones-illus svg')?.getAttribute('aria-label')).toBe('Picture of i0');
    expect(t.q('.bones-you-panel .bones-readout')).not.toBeNull();
    expect([...t.container.querySelectorAll('.bones-readout-row')].map((r) => (r as HTMLElement).dataset['down'])).toEqual(['false', 'false']);
  });

  it('draws neither without a picture or a readout in the manifest', () => {
    const plain = manifest({ readout: undefined, items: [{ ...item('i0'), illustration: undefined }] });
    const t = mount({ manifest: plain });
    expect(t.q('.bones-illus')).toBeNull();
    expect(t.q('.bones-readout')).toBeNull();
  });

  it('shows a row as down while the Interpreter says so, with the word "down", and up again, and announces the change', () => {
    const t = mount();
    t.key('keydown', 'a');
    const row = t.q<HTMLElement>('.bones-readout-row[data-id="r1"]') as HTMLElement;
    expect(row.dataset['down']).toBe('true');
    expect(row.querySelector('.bones-readout-word')?.textContent).toBe('down');
    expect(t.q('.bones-readout-live')?.textContent).toBe('First finger down');
    t.key('keyup', 'a');
    expect(row.dataset['down']).toBe('false');
    expect(t.q('.bones-readout-live')?.textContent).toBe('First finger up');
  });

  it('marks the dot and the row a mistake names, with text, and shows the next Item\'s picture clean after a correct result', () => {
    const t = mount();
    t.key('keydown', 'b'); // a mistake naming "part y"
    const marked = [...t.container.querySelectorAll('.bones-illus-shape--marked')];
    expect(marked.map((s) => s.getAttribute('data-id'))).toEqual(['s2']);
    expect(t.q('.bones-illus-part')?.textContent).toBe('part y');
    expect(t.q<HTMLElement>('.bones-readout-row[data-id="r2"]')?.dataset['marked']).toBe('true');
    expect(t.q('.bones-readout-row[data-id="r2"] .bones-readout-mark-text')?.textContent).toContain('Check');
    expect(t.q('.bones-illus-result')?.textContent).toContain('outlined');
    t.key('keydown', 'a'); // right: the item is passed and the next one starts
    expect(t.q('.bones-demo-panel .bones-illus svg')?.getAttribute('aria-label')).toBe('Picture of i1');
    expect(t.container.querySelectorAll('.bones-illus-shape--marked')).toHaveLength(0);
    expect([...t.container.querySelectorAll('.bones-readout-row')].every((r) => (r as HTMLElement).dataset['marked'] === 'false')).toBe(true);
  });

  it('reports once, and shows every row as up, when the manifest has a readout and the Interpreter has no indicators', () => {
    const warn = vi.mocked(console.warn);
    const t = mount({ withInterpreterIndicators: false });
    t.key('keydown', 'a');
    expect([...t.container.querySelectorAll('.bones-readout-row')].every((r) => (r as HTMLElement).dataset['down'] === 'false')).toBe(true);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('indicators')).length).toBe(1);
  });
});

describe('the App\'s own lines in the lesson (G6)', () => {
  it('captions the App\'s step line in place of the manifest\'s, and the notice for an event before its result', () => {
    const t = mount({ lines: { promptFor: (i) => `Start ${i.id} now`, noticeFor: (e) => (e.type === 'ev' ? 'I saw something' : null) } });
    expect(t.container.textContent).toContain('Start i0 now');
    expect(t.container.textContent).not.toContain('Manifest line for i0');
    t.key('keydown', 'b');
    expect(t.container.textContent).toContain('I saw something');
  });

  it('says the prompt again for the repeat key', () => {
    const t = mount({ lines: { promptFor: () => 'Do the thing', noticeFor: (e, i, c) => (e.type === 'repeat' && i && c ? `Again: ${i.id}` : null) } });
    t.key('keydown', 'r');
    expect(t.container.textContent).toContain('Again: i0');
  });

  it('has the same Item line, results and recap with any lines, working or not (P24)', () => {
    const variants: Lines[] = [
      {},
      { promptFor: (i) => `Prompt ${i.id}`, noticeFor: (e) => `Notice ${e.type}` },
      { promptFor: () => { throw new Error('p'); }, noticeFor: () => { throw new Error('n'); } },
      { promptFor: () => null, noticeFor: () => 5 as unknown as string },
    ];
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', 'r', 'z'), { maxLength: 12 }), (keys) => {
        const outcomes = variants.map((lines) => {
          const t = mount({ lines });
          for (const k of keys) {
            t.key('keydown', k);
            t.key('keyup', k);
          }
          const line = t.container.querySelector('.bones-item-line')?.textContent ?? '';
          const end = [...t.container.querySelectorAll('button')].find((b) => b.textContent?.includes('End lesson and see recap')) as HTMLButtonElement;
          end.click();
          const out = { line, recap: t.q('.bones-recap-text')?.textContent ?? '' };
          t.mounted.unmount();
          t.container.remove();
          mounts = mounts.filter((m) => m !== t.mounted);
          return out;
        });
        for (const o of outcomes.slice(1)) expect(o).toEqual(outcomes[0]);
      }),
    );
  }, 30_000); // 100 runs mount four lessons each: about 3 s alone, over the 5 s default when the whole suite runs in parallel
});

describe('what the camera lost, and hands too close together (G7)', () => {
  it('names the lost hand on the pause banner, calmly, and says and captions it', () => {
    const t = mount();
    t.mounted.sink.onRawFrame?.(t.frame(0, { leftHand: false }));
    t.setGate(PAUSED);
    t.mounted.sink.onGateEffect({ type: 'pause' } as never, PAUSED);
    const reason = t.q('.bones-pause-banner-reason')?.textContent ?? '';
    expect(reason).toBe(`I lost your left hand. Hold it up in front of the camera. ${TRACKING_REASSURANCE}`);
    expect(t.container.textContent).toContain('I lost your left hand. Hold it up in front of the camera.');
    expect(t.q('.bones-pause-banner-title')?.textContent).toBe(PAUSE_BANNER_COPY.title);
    t.setGate(ACTIVE);
    t.mounted.sink.onGateEffect({ type: 'resume' } as never, ACTIVE);
    expect(t.q<HTMLElement>('.bones-pause-banner')?.dataset['open']).toBe('false');
  });

  it('keeps the standard reason, and says nothing extra, when no required part is missing from the frame', () => {
    const t = mount();
    t.mounted.sink.onRawFrame?.(t.frame(0));
    t.setGate(PAUSED);
    t.mounted.sink.onGateEffect({ type: 'pause' } as never, PAUSED);
    expect(t.q('.bones-pause-banner-reason')?.textContent).toBe(PAUSE_BANNER_COPY.reason);
  });

  it('names both hands, and follows the latest frame while the card is open', () => {
    const t = mount();
    t.mounted.sink.onRawFrame?.(t.frame(0, { leftHand: false, rightHand: false }));
    t.setGate(PAUSED);
    t.mounted.sink.onGateEffect({ type: 'pause' } as never, PAUSED);
    expect(t.q('.bones-pause-banner-reason')?.textContent).toContain('I lost your left hand and your right hand. Hold them up in front of the camera.');
    t.mounted.sink.onRawFrame?.(t.frame(50, { rightHand: false }));
    expect(t.q('.bones-pause-banner-reason')?.textContent).toContain('I lost your right hand. Hold it up');
  });

  it('tells the learner once to move the hands apart after they have been too close for HAND_NOTICE_MS, and again only after a clear frame', () => {
    const t = mount();
    const hint = 'Your hands are too close together. Move them apart a little.';
    // The words also show in the speech bubble, so they are counted in the caption log, one line for each time they are said.
    const count = (): number => ((t.container.querySelector('.bones-transcript')?.textContent ?? '').split(hint).length - 1);
    for (let at = 0; at < HAND_NOTICE_MS; at += 100) t.mounted.sink.onRawFrame?.(t.frame(at, {}, { left: 'overlap' }));
    expect(count()).toBe(0);
    for (let at = HAND_NOTICE_MS; at <= 3 * HAND_NOTICE_MS; at += 100) t.mounted.sink.onRawFrame?.(t.frame(at, {}, { left: 'overlap' }));
    expect(count()).toBe(1);
    t.mounted.sink.onRawFrame?.(t.frame(4 * HAND_NOTICE_MS)); // a clear frame
    for (let at = 5 * HAND_NOTICE_MS; at <= 7 * HAND_NOTICE_MS; at += 100) t.mounted.sink.onRawFrame?.(t.frame(at, {}, { right: 'duplicate-label' }));
    expect(count()).toBe(2);
  });

  it('gives no overlap hint for hands that are only held, or to an App that needs one hand or a body', () => {
    const held = mount();
    for (let at = 0; at <= 3 * HAND_NOTICE_MS; at += 100) held.mounted.sink.onRawFrame?.(held.frame(at, {}, { left: 'held' }));
    expect(held.container.textContent).not.toContain('too close together');
    const one = mount({ manifest: manifest({ requiredHands: ['right'] }) });
    for (let at = 0; at <= 3 * HAND_NOTICE_MS; at += 100) one.mounted.sink.onRawFrame?.(one.frame(at, {}, { left: 'overlap' }));
    expect(one.container.textContent).not.toContain('too close together');
    const body = mount({ manifest: manifest({ landmarkers: ['pose', 'hands'], normalisation: 'body', requiredHands: undefined }) });
    for (let at = 0; at <= 3 * HAND_NOTICE_MS; at += 100) body.mounted.sink.onRawFrame?.(body.frame(at, {}, { left: 'overlap' }));
    expect(body.container.textContent).not.toContain('too close together');
  });

  it('changes no result: a hint or a pause card never touches the lesson', () => {
    const a = mount();
    const b = mount();
    for (let at = 0; at <= 3 * HAND_NOTICE_MS; at += 100) a.mounted.sink.onRawFrame?.(a.frame(at, { leftHand: false }, { left: 'overlap' }));
    for (const t of [a, b]) {
      t.key('keydown', 'a');
      t.key('keyup', 'a');
    }
    const line = (t: typeof a): string => t.container.querySelector('.bones-item-line')?.textContent ?? '';
    expect(line(a)).toBe(line(b));
  });
});

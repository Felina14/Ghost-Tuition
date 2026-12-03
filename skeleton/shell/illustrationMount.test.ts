// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest, StepContext } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// The lesson screen with an Item picture, the App's own lines (app-braille task 9.1 to 9.4). Fake window and a fixture Interpreter.
// Fixtures use made-up ids, parts and keys.

const ACTIVE: GateState = { phase: 'Active' };

const shape = (id: string, on: boolean, part: string) => ({ id, kind: 'dot' as const, x: id === 's1' ? 0.3 : 0.7, y: 0.4, label: id.toUpperCase(), part, on });
const item = (id: string): Item => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 1 },
  illustration: { caption: `Picture of ${id}`, shapes: [shape('s1', true, 'part x'), shape('s2', false, 'part y')] },
});
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'lines-app',
  title: 'Lines app',
  description: 'd',
  order: 0,
  supportLevels: ['guided', 'unguided'],
  keys: ['a', 'b', 'r'],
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
function mount(o: { manifest?: LessonManifest; lines?: Lines; gate?: () => GateState } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const m = o.manifest ?? manifest();
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, relayUrl: null });
  let gate = ACTIVE;
  const registration = {
    interpreter,
    onAppEvent,
    ...(o.lines ?? {}),
  } as unknown as AppRegistration;
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration,
    container,
    gateState: o.gate ?? (() => gate),
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const key = (type: 'keydown' | 'keyup', k: string): void => void document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
  const q = <T extends Element>(sel: string): T | null => container.querySelector<T>(sel);
  return { container, mounted, key, q, setGate: (g: GateState) => void (gate = g) };
}

describe('the Item picture in the lesson (G3)', () => {
  it('draws the current Item\'s picture in the Demo_Panel', () => {
    const t = mount();
    expect(t.q('.bones-demo-panel .bones-illus')?.hasAttribute('hidden')).toBe(false);
    expect(t.q('.bones-demo-panel .bones-illus svg')?.getAttribute('aria-label')).toBe('Picture of i0');
  });

  it('draws no picture without one in the manifest', () => {
    const plain = manifest({ items: [{ ...item('i0'), illustration: undefined }] });
    const t = mount({ manifest: plain });
    expect(t.q('.bones-illus')).toBeNull();
  });

  it('marks the dot a mistake names, with text, and shows the next Item\'s picture clean after a correct result', () => {
    const t = mount();
    t.key('keydown', 'b'); // a mistake naming "part y"
    const marked = [...t.container.querySelectorAll('.bones-illus-shape--marked')];
    expect(marked.map((s) => s.getAttribute('data-id'))).toEqual(['s2']);
    expect(t.q('.bones-illus-part')?.textContent).toBe('part y');
    expect(t.q('.bones-illus-result')?.textContent).toContain('outlined');
    t.key('keydown', 'a'); // right: the item is passed and the next one starts
    expect(t.q('.bones-demo-panel .bones-illus svg')?.getAttribute('aria-label')).toBe('Picture of i1');
    expect(t.container.querySelectorAll('.bones-illus-shape--marked')).toHaveLength(0);
  });
});

describe('the App\'s own lines in the lesson (G6)', () => {
  it('shows the App\'s line for the item, and the notice for an event before its result', () => {
    const t = mount({ lines: { promptFor: (i) => `Start ${i.id} now`, noticeFor: (e) => (e.type === 'ev' ? 'I saw something' : null) } });
    expect(t.container.textContent).toContain('Start i0 now');
    t.key('keydown', 'b');
    expect(t.container.textContent).toContain('I saw something');
  });

  it('says the prompt again for the repeat key', () => {
    const t = mount({ lines: { promptFor: () => 'Do the thing', noticeFor: (e, i) => (e.type === 'repeat' && i ? `Again: ${i.id}` : null) } });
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


// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { Interpreter, InterpreterInput } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// The lesson screen with declared keys (app-braille task 8.1), with a fake window and a recording Interpreter. Fixtures use made-up keys and ids.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };

const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'keys-app',
  title: 'Keys app',
  description: 'd',
  order: 0,
  landmarkers: [],
  supportLevels: ['s'],
  items: [{ id: 'i0', label: 'i0', pass: { consecutiveCorrect: 1 } }],
  levels: [{ id: 'L', items: ['i0'] }],
  keys: ['a', 'b', 'x'],
  ...over,
});

type Seen = { kind: string; key: string; repeat?: boolean };
function recordingInterpreter(seen: Seen[]): Interpreter<number> {
  return {
    eventTypes: ['x'],
    initial: () => 0,
    step: (s, i: InterpreterInput) => {
      if (i.kind === 'key') seen.push({ kind: 'key', key: i.key, ...(i.repeat ? { repeat: true } : {}) });
      if (i.kind === 'key-up') seen.push({ kind: 'key-up', key: i.key });
      return { state: s, events: [] };
    },
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: () => null,
  };
}

/** A window with the few things the lesson screen needs, and listeners that tests can fire. */
function fakeWindow(media?: { matches: boolean }) {
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    addEventListener: (type: string, fn: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type))?.add(fn),
    removeEventListener: (type: string, fn: () => void) => void listeners.get(type)?.delete(fn),
    matchMedia: media ? () => ({ matches: media.matches, addEventListener: () => undefined, removeEventListener: () => undefined }) : undefined,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined },
    Blob,
  } as unknown as Window & typeof globalThis;
  return { win, fire: (type: string) => listeners.get(type)?.forEach((f) => f()), count: (type: string) => listeners.get(type)?.size ?? 0 };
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

function mount(o: { manifest?: LessonManifest; gate?: () => GateState; media?: { matches: boolean }; withInterpreter?: boolean } = {}) {
  const seen: Seen[] = [];
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const w = fakeWindow(o.media);
  const m = o.manifest ?? manifest();
  const build = createLessonMount({ win: w.win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration: (o.withInterpreter === false ? {} : { interpreter: recordingInterpreter(seen) }) as AppRegistration,
    camera: false,
    container,
    gateState: o.gate ?? (() => ACTIVE),
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const key = (type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent => {
    const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    return e;
  };
  return { seen, container, w, mounted, key };
}

describe('declared keys (G1)', () => {
  it('sends a declared key down, then repeats marked, then up, in lower case, and nothing for another key', () => {
    const t = mount();
    t.key('keydown', 'a');
    t.key('keydown', 'a', { repeat: true });
    t.key('keydown', 'A');
    t.key('keydown', 'z');
    t.key('keyup', 'a');
    t.key('keyup', 'z');
    expect(t.seen).toEqual([{ kind: 'key', key: 'a' }, { kind: 'key', key: 'a', repeat: true }, { kind: 'key', key: 'a', repeat: true }, { kind: 'key-up', key: 'a' }]);
  });

  it('lets a held key up when the window loses focus, in order, and not again at the key-up that follows', () => {
    const t = mount();
    t.key('keydown', 'x');
    t.key('keydown', 'b');
    t.w.fire('blur');
    t.key('keyup', 'x');
    expect(t.seen).toEqual([{ kind: 'key', key: 'x' }, { kind: 'key', key: 'b' }, { kind: 'key-up', key: 'b' }, { kind: 'key-up', key: 'x' }]);
  });

  it('delivers a declared key while a button has focus, but not while a text field has focus, and lets a held key up wherever focus is', () => {
    const t = mount();
    const field = document.createElement('input');
    const btn = document.createElement('button');
    document.body.append(field, btn);
    t.key('keydown', 'a', {}, btn);
    t.key('keydown', 'b', {}, field);
    t.key('keyup', 'a', {}, field);
    expect(t.seen).toEqual([{ kind: 'key', key: 'a' }, { kind: 'key-up', key: 'a' }]);
    field.remove();
    btn.remove();
  });

  it('ignores keys with Ctrl, Meta or Alt, which belong to the browser and the screen reader', () => {
    const t = mount();
    t.key('keydown', 'a', { ctrlKey: true });
    t.key('keydown', 'b', { metaKey: true });
    t.key('keydown', 'x', { altKey: true });
    expect(t.seen).toEqual([]);
  });

  it('delivers nothing while the lesson is paused, and nothing after the screen is left', () => {
    const paused = mount({ gate: () => PAUSED });
    paused.key('keydown', 'a');
    expect(paused.seen).toEqual([]);
    const live = mount();
    live.mounted.unmount();
    live.key('keydown', 'a');
    live.key('keyup', 'a');
    expect(live.seen).toEqual([]);
    expect(live.w.count('blur')).toBe(0);
  });

  it('keeps the older rule for an App with no `keys`: key-down only, no key-up and no blur handling', () => {
    const t = mount({ manifest: manifest({ keys: undefined }) });
    t.key('keydown', 'q');
    t.key('keyup', 'q');
    expect(t.seen).toEqual([{ kind: 'key', key: 'q' }]);
    expect(t.w.count('blur')).toBe(0);
  });
});

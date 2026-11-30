// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import { setDiagnosticSink } from '../diagnostic';
import { serializeRecording } from '../recorder/serialize';
import type { LandmarkFrame, NormalisedFrame } from '../types/frame';
import type { Checker } from '../types/judging';
import type { Item, LessonManifest, Recording } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';
import { demonstrationPaths, loadTakes, recordingPath } from './takes';

// K1 and K1b: the shell loads every take of an item and passes the parsed takes to the Checker's `targetFor`. Generic fixtures, no App and no camera.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const pose = [{ x: 0, y: 0, z: 0 }];
const take = (n: number): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, pose }, { t: 50, pose }], meta: { take: n } });
const texts: Record<string, string> = {
  '/apps/fix/recordings/t1.json': serializeRecording(take(1)),
  '/apps/fix/recordings/bad.json': '{ not json',
  '/apps/fix/recordings/t3.json': serializeRecording(take(3)),
};
const item = (over: Partial<Item> = {}): Item => ({ id: 'i0', label: 'one', pass: { consecutiveCorrect: 1 }, attemptWindowMs: 100, ...over });

describe('loadTakes and demonstrationPaths', () => {
  let lines: string[] = [];
  let restore: (line: string) => void;
  beforeEach(() => {
    lines = [];
    restore = setDiagnosticSink((l) => lines.push(l));
  });
  afterEach(() => void setDiagnosticSink(restore));

  it('lists the one recording, or the recordings list, in manifest order', () => {
    expect(demonstrationPaths(item({ recording: 'recordings/t1.json' }))).toEqual(['recordings/t1.json']);
    expect(demonstrationPaths(item({ recordings: ['b', 'a'] }))).toEqual(['b', 'a']);
    expect(demonstrationPaths(item())).toEqual([]);
    expect(demonstrationPaths(null)).toEqual([]);
    expect(recordingPath('/apps/fix/lesson.json', 'recordings/t1.json')).toBe('/apps/fix/recordings/t1.json');
  });

  it('parses the takes in manifest order, drops a bad one with a diagnostic naming the path, and keeps the manifest positions', () => {
    const out = loadTakes('fix', '/apps/fix/lesson.json', item({ recordings: ['recordings/t1.json', 'recordings/bad.json', 'recordings/missing.json', 'recordings/t3.json'] }), texts);
    expect(out.takes.map((t) => t.meta?.take)).toEqual([1, 3]);
    expect(out.index).toEqual([0, 3]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('recordings/bad.json');
    expect(lines[1]).toContain('recordings/missing.json');
  });
});

describe('the lesson screen gives the loaded takes to the frame Checker target', () => {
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

  const win = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    crypto: { randomUUID: () => 'id' },
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;

  it('calls targetFor(item, takes) with the parsed takes in order, and the Checker result reaches the lesson', () => {
    const manifest: LessonManifest = {
      id: 'fix', title: 'Fixture', description: 'd', order: 0, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['s'],
      items: [item({ recordings: ['recordings/t1.json', 'recordings/bad.json', 'recordings/t3.json'] })],
      levels: [{ id: 'L', items: ['i0'] }],
    };
    const seen: { item: string; takes: number[]; paths: readonly string[] }[] = [];
    const checker: Checker<string> = { check: () => ({ status: 'correct' }) };
    const registration: AppRegistration<string> = {
      checker: { checker, targetFor: (it, takes, paths) => (seen.push({ item: it.id, takes: takes.map((t) => t.meta?.take ?? 0), paths }), 'target') },
    };
    const previous = setDiagnosticSink(() => undefined);
    const container = document.createElement('div');
    document.body.append(container);
    const ctx: LessonMountContext = {
      app: { id: 'fix', title: 'Fixture', description: 'd', manifest, path: '/apps/fix/lesson.json' },
      registration: registration as unknown as AppRegistration,
      camera: true,
      container,
      gateState: () => ACTIVE,
      newSession: () => undefined,
    };
    const m = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: texts, relayUrl: null })(ctx);
    mounts.push(m);
    m.start();
    (container.querySelector('.bones-primary-action') as HTMLButtonElement).click();
    const frame = (t: number): { raw: LandmarkFrame; normalised: NormalisedFrame } => ({ raw: { t } as unknown as LandmarkFrame, normalised: { mode: 'body', t, confidence: 1, pose } });
    for (const t of [0, 50, 100, 150, 200]) m.sink.onDeliver(frame(t));
    setDiagnosticSink(previous);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]).toEqual({ item: 'i0', takes: [1, 3], paths: ['recordings/t1.json', 'recordings/t3.json'] });
  });
});

// first-run-fixes task 2.4 (clause 3.5): an item with a recording keeps the Player and its controls; one whose recording cannot be loaded keeps its note.
describe('first-run-fixes preservation: the recording demonstration', () => {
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
  const win = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    crypto: { randomUUID: () => 'id' },
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;

  function mountWith(recordings: string[]): HTMLElement {
    const manifest: LessonManifest = {
      id: 'fix', title: 'Fixture', description: 'd', order: 0, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['s'],
      items: [item({ recordings })],
      levels: [{ id: 'L', items: ['i0'] }],
    };
    const previous = setDiagnosticSink(() => undefined);
    const container = document.createElement('div');
    document.body.append(container);
    const ctx: LessonMountContext = {
      app: { id: 'fix', title: 'Fixture', description: 'd', manifest, path: '/apps/fix/lesson.json' },
      registration: { checker: { checker: { check: () => ({ status: 'correct' }) } as Checker<string>, targetFor: () => 'target' } } as unknown as AppRegistration,
      camera: true,
      container,
      gateState: () => ACTIVE,
      newSession: () => undefined,
    };
    const m = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: texts, relayUrl: null })(ctx);
    mounts.push(m);
    m.start();
    setDiagnosticSink(previous);
    return container;
  }

  it('shows the speed control of the Player for an item whose recording loads', () => {
    const c = mountWith(['recordings/t1.json']);
    expect(c.querySelector('.bones-demo-controls select')).not.toBeNull();
    expect(c.textContent).not.toContain('The demonstration could not be loaded for this item.');
  });

  it('offers "Show another signer" with the takes that loaded when there are several, and not for one take', () => {
    const several = mountWith(['recordings/t1.json', 'recordings/bad.json', 'recordings/t3.json']);
    expect(several.querySelector('label.bones-take-picker select')?.querySelectorAll('option')).toHaveLength(2);
    document.body.innerHTML = '';
    const one = mountWith(['recordings/t1.json']);
    expect(one.querySelector('.bones-take-picker')).toBeNull();
  });

  it('keeps the demonstration controls: play, step, replay and speed', () => {
    const c = mountWith(['recordings/t1.json']);
    const group = c.querySelector('[role="group"][aria-label="Demonstration controls"]') as HTMLElement;
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Step back', expect.stringMatching(/^(Play|Pause|Resume)$/), 'Step forward', 'Replay']);
  });

  it('still says so when the item has a recording that cannot be parsed', () => {
    const c = mountWith(['recordings/bad.json']);
    expect(c.querySelector('.bones-demo-controls select')).toBeNull();
    expect(c.textContent).toContain('The demonstration could not be loaded for this item.');
  });
});

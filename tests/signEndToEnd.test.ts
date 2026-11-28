// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/sign/index';
import { signFrames } from '../apps/sign/tests/signs';
import { IX, P } from '../apps/sign/tests/frames';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import { serializeRecording } from '../skeleton/recorder/serialize';
import type { LandmarkFrame, NormalisedFrame } from '../skeleton/types/frame';
import type { Recording } from '../skeleton/types/lesson';
import { getAppRegistration, registerApp } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';

// Task 10.4: Bones Sign registers with the Skeleton and runs a whole lesson step by step, with SYNTHETIC takes (a made-up movement, not an ASL sign) and a fake clock:
// the demonstration, a correct attempt, a mistake with a retry, a second mistake that moves the lesson to slow motion, and a "could not see" result that changes nothing.
const lessonText = readFileSync(join(import.meta.dirname, '../apps/sign/lesson.json'), 'utf8');
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const TAKE_PATHS = ['recordings/synthetic-take1.json', 'recordings/synthetic-take2.json', 'recordings/synthetic-take3.json'];

describe('the registration', () => {
  it('registers under "sign" with the frame Checker, the answer Checker, the recap, the feature list and the confusion setting, and no Interpreter', () => {
    const reg = getAppRegistration('sign');
    expect(reg).toBeDefined();
    expect(reg?.checker?.checker.occlusionAware).toBe(true);
    expect(typeof reg?.checker?.targetFor).toBe('function');
    expect(typeof reg?.transcriptChecker?.checker.check).toBe('function');
    expect(typeof reg?.recap).toBe('function');
    expect(typeof reg?.features).toBe('function');
    expect(reg?.confusion).toMatchObject({ minTakes: 3 });
    expect(reg?.confusion?.parts.length).toBe(4);
    expect(reg?.nonCameraPath).toBe(false);
    expect(reg?.interpreter).toBeUndefined();
    expect(reg?.onAppEvent).toBeUndefined();
    expect(reg?.strokeChecker).toBeUndefined();
  });

  it('refuses to register the same id twice', () => {
    expect(() => registerApp('sign', {})).toThrow(/already registered/);
  });

  it('lists the features of a sign, and none for an item it cannot read', () => {
    const reg = getAppRegistration('sign');
    const doc = JSON.parse(lessonText) as { items: { id: string }[] };
    const parsed = parseManifest(lessonText, { recordingPaths: new Set() });
    if (!parsed.ok) throw new Error('does not parse');
    const hello = parsed.manifest.items.find((i) => i.id === 'hello');
    const names = reg?.features?.(hello as never).map((f) => f.name);
    expect(names).toEqual(['hand', 'handshape', 'movement']);
    const quiet = setDiagnosticSink(() => undefined);
    expect(reg?.features?.({ id: 'x', label: 'x', pass: { consecutiveCorrect: 1 } })).toEqual([]);
    setDiagnosticSink(quiet);
    expect(doc.items.length).toBe(24);
  });
});

describe('a whole lesson with synthetic takes', () => {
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

  /** One synthetic performance as a recording, in the format of a take file. */
  const recording = (seed: number): Recording => ({
    formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false,
    frames: signFrames({ seed, jitter: 0.01 }).map((f) => ({ t: f.t, ...(f.mode === 'body' ? { pose: f.pose, ...(f.hands ? { hands: f.hands } : {}), ...(f.face ? { face: f.face } : {}) } : {}) })),
  });

  function mount() {
    // The same lesson.json, with three synthetic takes for `hello` and a short attempt window so that a test attempt is a few frames long.
    const doc = JSON.parse(lessonText) as { items: Record<string, unknown>[] };
    const hello = doc.items.find((i) => i['id'] === 'hello') as Record<string, unknown>;
    hello['recordings'] = TAKE_PATHS;
    hello['attemptWindowMs'] = 600;
    const parsed = parseManifest(JSON.stringify(doc), { recordingPaths: new Set(TAKE_PATHS) });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const texts = Object.fromEntries(TAKE_PATHS.map((p, i) => [`/apps/sign/${p}`, serializeRecording(recording(i + 1))]));
    const container = document.createElement('div');
    document.body.append(container);
    const win = {
      requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined,
      AudioContext: class { close = async () => undefined; }, crypto: { randomUUID: () => 'id' }, navigator: {}, matchMedia: undefined, location: { search: '?test=1' },
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob,
    } as unknown as Window & typeof globalThis;
    const ctx: LessonMountContext = {
      app: { id: 'sign', title: parsed.manifest.title, description: parsed.manifest.description, manifest: parsed.manifest, path: '/apps/sign/lesson.json' },
      registration: getAppRegistration('sign'), camera: true, container, gateState: () => ACTIVE, newSession: () => undefined,
    };
    const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: texts, relayUrl: null })(ctx);
    mounts.push(mounted);
    mounted.start();
    let base = 0;
    /** Delivers an attempt: Start (or Try again), then its frames, then one frame past the window. */
    const attempt = (frames: readonly NormalisedFrame[]): void => {
      (container.querySelector('.bones-primary-action') as HTMLButtonElement).click();
      const at = (f: NormalisedFrame, t: number): { raw: LandmarkFrame; normalised: NormalisedFrame } => ({ raw: { t } as unknown as LandmarkFrame, normalised: { ...f, t } });
      frames.forEach((f, i) => mounted.sink.onDeliver(at(f, base + i * 50)));
      mounted.sink.onDeliver(at(frames[frames.length - 1] as NormalisedFrame, base + 650));
      base += 10_000;
    };
    return {
      container, attempt,
      tally: (): string => container.querySelector('.bones-practice [role="status"]')?.textContent ?? '',
      speed: (): string => (container.querySelector('.bones-demo-controls select:not([name])') as HTMLSelectElement | null)?.value ?? '',
      item: (): string => container.querySelector('.bones-item-line')?.textContent ?? '',
      primary: (): string => container.querySelector('.bones-primary-action')?.textContent ?? '',
      transcript: (): string => container.querySelector('.bones-transcript')?.textContent ?? '',
    };
  }

  const good = (): NormalisedFrame[] => signFrames({ seed: 9, jitter: 0.01 });
  const wrongPath = (): NormalisedFrame[] => signFrames({ seed: 9, jitter: 0.01, edge: P(1.4, 0) });
  const elbowHidden = (): NormalisedFrame[] => good().map((f) => (f.mode === 'body' ? ({ ...f, poseVisibility: (f.poseVisibility ?? []).map((v, i) => (i === IX.elbowR ? 0 : v)) } as NormalisedFrame) : f));

  it('shows the demonstration, judges a correct attempt, a mistake and its retry, moves to slow motion after two mistakes, and a "could not see" result changes nothing', () => {
    const quiet = setDiagnosticSink(() => undefined);
    try {
      const t = mount();
      // The demonstration: three takes to pick from, at normal speed, with the controls.
      expect([...(t.container.querySelector('.bones-take-picker select') as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Take 1', 'Take 2', 'Take 3']);
      expect([...t.container.querySelectorAll('.bones-demo-controls button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Step back', 'Step forward', 'Replay']));
      expect(t.speed()).toBe('1');
      expect(t.item()).toBe('Now practising: hello');
      expect(t.primary()).toBe('Start');
      // Not yet reviewed: the notice and the citation line are on the screen as text.
      expect(t.container.querySelector('.bones-item-notice-list')?.textContent).toBe('Not yet reviewed by a signer');
      expect(t.container.querySelector('.bones-citation')?.textContent).toContain('Source:');
      expect(t.tally()).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');

      // A correct attempt.
      t.attempt(good());
      expect(t.tally()).toBe('Attempts 1, Correct 1, Mistake 0, Uncertain 0');
      expect(t.primary()).toBe('Try again');
      expect(t.item()).toBe('Now practising: hello'); // two in a row are needed

      // A mistake, then a retry that is a mistake again: the second one in a row lowers the support to slow motion.
      t.attempt(wrongPath());
      expect(t.tally()).toBe('Attempts 2, Correct 1, Mistake 1, Uncertain 0');
      expect(t.speed()).toBe('1');
      t.attempt(wrongPath());
      expect(t.tally()).toBe('Attempts 3, Correct 1, Mistake 2, Uncertain 0');
      expect(t.speed()).toBe('0.5');
      expect(t.transcript().toLowerCase()).toContain('path');

      // An attempt in which the elbow was never seen: it is counted as uncertain in the log, says what it could not see, and changes nothing in the lesson.
      t.attempt(elbowHidden());
      expect(t.tally()).toBe('Attempts 4, Correct 1, Mistake 2, Uncertain 1');
      expect(t.speed()).toBe('0.5');
      expect(t.item()).toBe('Now practising: hello');
      expect(t.transcript().toLowerCase()).toMatch(/couldn.t see|could not see|can.t see/);

      // Two correct attempts in a row pass the sign, and the lesson moves on.
      t.attempt(good());
      t.attempt(good());
      expect(t.tally()).toBe('Attempts 6, Correct 3, Mistake 2, Uncertain 1');
      expect(t.item()).toBe('Now practising: yes');
    } finally {
      setDiagnosticSink(quiet);
    }
  });
});

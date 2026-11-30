import { readdirSync, readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CALIBRATION_HOLD_DURATION_MS, LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import type { GateEffect } from '../gate/gate';
import type { LandmarkerName } from '../types/frame';
import { classifyCameraError, createWatchdog, type CameraConstraints, type CameraHandle, type CameraSource, type FrameScheduler, type TimerHost } from './camera';
import { createFrameLoop } from './frameLoop';
import type { FaceResultLike, HandResultLike, LandmarkerFactory, PoseResultLike } from './landmarkers';
import { createTracker, type TrackerConfig } from './tracker';
import { createGateRunner, type DeliveredFrame } from './runner';
import { setDiagnosticSink } from '../diagnostic';
import { HAND_HOLD_MS, NO_HANDS } from '../../tests/fixtures/handTestSupport';
import { handResultOfSynthetic, realLabel, syntheticHand } from '../../tests/arbitraries';

// ---- Fakes: no camera, no models, no timers ---------------------------------------------------

const fakeVideo = { videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement;

function fakeScheduler() {
  let pending: ((t: number) => void) | null = null;
  let nextId = 1;
  const s: FrameScheduler & { emit(t: number): boolean; pending(): boolean } = {
    request(cb) {
      pending = cb;
      return nextId++;
    },
    cancel() {
      pending = null;
    },
    emit(t) {
      const cb = pending;
      if (!cb) return false;
      pending = null;
      cb(t);
      return true;
    },
    pending: () => pending !== null,
  };
  return s;
}

const goodPose: PoseResultLike = {
  landmarks: [Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.4, z: 0, visibility: 0.95 }))],
};
const handPts = Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + i / 100, y: 0.5, z: 0 }));

/** A stand-in stream: the preview only passes it on, so identity is all a test needs. */
const fakeStream = { id: 'fake-stream' } as unknown as MediaStream;

function world(opts: { camera?: 'ok' | 'denied' | 'none' | 'broken'; modelsFail?: boolean } = {}) {
  const log = { opened: [] as CameraConstraints[], stopped: 0, created: [] as string[], closed: [] as string[], effects: [] as GateEffect[], delivered: [] as DeliveredFrame[], errors: [] as string[], perf: [] as string[] };
  const results: { pose: PoseResultLike; hands: HandResultLike; face: FaceResultLike } = {
    pose: goodPose,
    hands: { landmarks: [handPts, handPts.map((p) => ({ ...p, x: p.x + 0.3 }))], handedness: [[{ categoryName: realLabel('right'), score: 0.95 }], [{ categoryName: realLabel('left'), score: 0.95 }]] },
    face: { faceLandmarks: [Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.3, z: 0 }))] },
  };
  const camera: CameraSource = {
    async open(c) {
      log.opened.push(c);
      if (opts.camera === 'denied') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      if (opts.camera === 'none') throw Object.assign(new Error('none'), { name: 'NotFoundError' });
      if (opts.camera === 'broken') throw Object.assign(new Error('busy'), { name: 'NotReadableError' });
      const h: CameraHandle = { video: fakeVideo, stream: fakeStream, stop: () => void log.stopped++ };
      return h;
    },
  };
  const det = <T>(kind: string, pick: () => T) => ({ close: () => void log.closed.push(kind), detectForVideo: () => pick() });
  const factory: LandmarkerFactory = {
    createPose: async () => (log.created.push('pose'), opts.modelsFail ? Promise.reject(new Error('offline')) : det('pose', () => results.pose)),
    createHands: async () => (log.created.push('hands'), det('hands', () => results.hands)),
    createFace: async () => (log.created.push('face'), det('face', () => results.face)),
  };
  const scheduler = fakeScheduler();
  const timers: TimerHost & { fire(): void; running(): boolean } = (() => {
    let fn: (() => void) | null = null;
    return { setInterval: (f) => ((fn = f), 1), clearInterval: () => void (fn = null), fire: () => fn?.(), running: () => fn !== null };
  })();
  let clock = 0;
  const make = (config: TrackerConfig) =>
    createTracker(config, {
      camera,
      factory,
      makeScheduler: () => scheduler,
      timers,
      now: () => clock,
      onDeliver: (f) => void log.delivered.push(f),
      onGateEffect: (e) => void log.effects.push(e),
      onError: (_k, m) => void log.errors.push(m),
      onPerformanceMode: (a) => void log.perf.push(a.type),
    });
  return { log, results, scheduler, timers, make, setNow: (t: number) => void (clock = t) };
}

const bodyConfig: TrackerConfig = { declared: ['pose'], mode: 'body', nonCameraPath: false };

describe('camera helpers', () => {
  it('classifies getUserMedia errors', () => {
    expect(classifyCameraError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyCameraError({ name: 'SecurityError' })).toBe('denied');
    expect(classifyCameraError({ name: 'NotFoundError' })).toBe('no-camera');
    expect(classifyCameraError({ name: 'NotReadableError' })).toBe('error');
    expect(classifyCameraError(null)).toBe('error');
  });

  it('the watchdog ticks only when no frame arrived for GATE_WATCHDOG_MS', () => {
    const ticks: number[] = [];
    let now = 0;
    let fn: () => void = () => undefined;
    const w = createWatchdog({ setInterval: (f) => ((fn = f), 1), clearInterval: () => undefined }, () => now, (t) => ticks.push(t));
    w.start();
    now = 60;
    w.noteFrame(50);
    fn();
    expect(ticks).toEqual([]);
    now = 160;
    fn();
    expect(ticks).toEqual([160]);
    w.stop();
  });
});

describe('frame loop', () => {
  it('processes each camera frame once, keeps timestamps strictly increasing, and stops cleanly', () => {
    const w = world();
    const times: number[] = [];
    let calls = 0;
    const loop = createFrameLoop({
      getVideo: () => fakeVideo,
      scheduler: w.scheduler,
      landmarkers: { pose: { close() {}, detectForVideo: (_v, t) => (times.push(t), calls++, goodPose) }, closeAll() {} },
      declared: ['pose'],
      required: () => ['leftShoulder', 'rightShoulder'],
      onFrame: () => undefined,
    });
    loop.start();
    w.scheduler.emit(100);
    w.scheduler.emit(100); // same timestamp twice: bumped, not repeated
    w.scheduler.emit(99);
    expect(times).toEqual([100, 101, 102]);
    loop.stop();
    expect(w.scheduler.emit(500)).toBe(false);
    expect(calls).toBe(3);
  });

  it('a throwing detector counts as nothing detected, is reported once, and the loop continues', () => {
    const w = world();
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => lines.push(l));
    const frames: number[] = [];
    const loop = createFrameLoop({
      getVideo: () => fakeVideo,
      scheduler: w.scheduler,
      landmarkers: { pose: { close() {}, detectForVideo: () => { throw new Error('gpu lost'); } }, closeAll() {} },
      declared: ['pose'],
      required: () => ['leftShoulder', 'rightShoulder'],
      onFrame: (f) => frames.push(f.confidence),
    });
    loop.start();
    w.scheduler.emit(1);
    w.scheduler.emit(2);
    setDiagnosticSink(prev);
    expect(frames).toEqual([0, 0]);
    expect(lines).toHaveLength(1);
  });

  it('with a face stride of 2 the face landmarker runs on every second frame and the last result is carried forward', () => {
    const w = world();
    let faceCalls = 0;
    const seen: (number | undefined)[] = [];
    const loop = createFrameLoop({
      getVideo: () => fakeVideo,
      scheduler: w.scheduler,
      landmarkers: { face: { close() {}, detectForVideo: () => (faceCalls++, w.results.face) }, closeAll() {} },
      declared: ['face'],
      required: () => ['head'],
      onFrame: (f) => seen.push(f.face?.length),
    });
    loop.setFaceStride(2);
    loop.start();
    for (let t = 0; t < 6; t++) w.scheduler.emit(t * 33);
    expect(faceCalls).toBe(3);
    expect(seen).toEqual([478, 478, 478, 478, 478, 478]);
  });
});

describe('gate runner', () => {
  it('delivers raw and normalised frames together, only through the gate', () => {
    const delivered: DeliveredFrame[] = [];
    const effects: GateEffect[] = [];
    const runner = createGateRunner({ mode: 'body', onDeliver: (f) => delivered.push(f), onEffect: (e) => effects.push(e) });
    runner.dispatch({ kind: 'launch', needsTracking: true, required: ['leftShoulder', 'rightShoulder'], nonCameraPath: false });
    runner.dispatch({ kind: 'cameraGranted' });
    const frame = (t: number) => ({
      t, aspect: 4 / 3, confidence: 0.9, lowConfidence: false,
      parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } },
      pose: goodPose.landmarks[0]!.map((p) => ({ ...p, visibility: 0.9 })),
    });
    runner.frame(frame(0));
    runner.frame(frame(CALIBRATION_HOLD_DURATION_MS)); // calibration completes
    expect(delivered).toHaveLength(0);
    expect(effects.some((e) => e.type === 'ready')).toBe(true);
    runner.frame(frame(1100));
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.raw.t).toBe(1100);
    expect(delivered[0]?.normalised.mode).toBe('body');
  });
});

describe('Tracker with fakes', () => {
  async function toActive(declared: LandmarkerName[] = ['pose'], config: Partial<TrackerConfig> = {}) {
    const w = world();
    const t = w.make({ ...bodyConfig, declared, ...config });
    t.launch();
    await t.confirmCamera();
    w.setNow(0);
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    return { w, t };
  }

  it('walks Explaining -> Calibrating -> Active and delivers raw plus normalised frames', async () => {
    const w = world();
    const t = w.make(bodyConfig);
    t.launch();
    expect(t.state().phase).toBe('Explaining');
    expect(w.log.effects.map((e) => e.type)).toEqual(['showExplanation']);
    await t.confirmCamera();
    expect(t.state().phase).toBe('Calibrating');
    expect(w.log.opened).toEqual([{ width: 640, height: 480, fps: 30 }]);
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS + 33);
    expect(w.log.delivered).toHaveLength(1);
    expect(w.log.delivered[0]?.raw.pose).toHaveLength(33);
    expect(w.log.delivered[0]?.normalised.mode).toBe('body');
  });

  it('creates only the declared landmarkers', async () => {
    const { w } = await toActive(['pose']);
    expect(w.log.created).toEqual(['pose']);
    const h = world();
    const t = h.make({ declared: ['hands'], mode: 'hand', nonCameraPath: false });
    t.launch();
    await t.confirmCamera();
    expect(h.log.created).toEqual(['hands']);
  });

  it('permission denied and no camera go back to Idle with the right message, and offer the non-camera path where there is one', async () => {
    for (const [camera, reason] of [['denied', 'denied'], ['none', 'no-camera'], ['broken', 'no-camera']] as const) {
      for (const offer of [true, false]) {
        const w = world({ camera });
        const t = w.make({ ...bodyConfig, nonCameraPath: offer });
        t.launch();
        await t.confirmCamera();
        expect(t.state().phase).toBe('Idle');
        expect(w.log.effects.at(-1)).toEqual({ type: 'showUnavailable', reason, offerNonCameraPath: offer });
        expect(w.log.created).toEqual([]);
      }
    }
  });

  it('a model download failure stops the camera, reports it and returns to Idle', async () => {
    const w = world({ modelsFail: true });
    const t = w.make(bodyConfig);
    t.launch();
    await t.confirmCamera();
    expect(w.log.errors).toEqual(['offline']);
    expect(w.log.stopped).toBe(1);
    expect(t.state().phase).toBe('Idle');
  });

  it('losing the learner pauses the lesson and no frame is delivered while lost', async () => {
    const { w, t } = await toActive();
    const base = CALIBRATION_HOLD_DURATION_MS;
    w.results.pose = { landmarks: [] };
    for (let i = 1; i <= 20; i++) w.scheduler.emit(base + i * 33);
    expect(t.state().phase).toBe('Paused');
    expect(w.log.effects.some((e) => e.type === 'pause')).toBe(true);
    expect(w.log.delivered).toHaveLength(0);
    expect(LOSS_DEBOUNCE_WINDOW_MS).toBeLessThan(20 * 33);
  });

  it('a stalled stream is caught by the watchdog tick', async () => {
    const { w, t } = await toActive();
    w.setNow(CALIBRATION_HOLD_DURATION_MS + 10);
    w.timers.fire();
    w.setNow(CALIBRATION_HOLD_DURATION_MS + 10 + 120);
    w.timers.fire();
    w.setNow(CALIBRATION_HOLD_DURATION_MS + 10 + 120 + LOSS_DEBOUNCE_WINDOW_MS + 100);
    w.timers.fire();
    expect(t.state().phase).toBe('Paused');
  });

  it('leave stops every camera track, closes every landmarker, stops the loop and the watchdog', async () => {
    const { w, t } = await toActive(['pose', 'hands', 'face'], { mode: 'body' });
    t.leave();
    t.leave();
    expect(w.log.stopped).toBe(1);
    expect(w.log.closed.sort()).toEqual(['face', 'hands', 'pose']);
    expect(w.scheduler.pending()).toBe(false);
    expect(w.timers.running()).toBe(false);
    expect(t.state().phase).toBe('Stopped');
    expect(w.log.effects.at(-1)).toEqual({ type: 'stopCamera' });
  });

  it('leaving while the camera is still opening releases the stream when it arrives', async () => {
    const w = world();
    const t = w.make(bodyConfig);
    t.launch();
    const pending = t.confirmCamera();
    t.leave();
    await pending;
    expect(w.log.stopped).toBe(1);
    expect(w.log.created).toEqual([]);
  });

  it('a slow run steps the ladder: the camera is reopened at 480x360, then the face runs on every second frame', async () => {
    const { w } = await toActive(['pose', 'face'], { mode: 'body' });
    // About 12 fps for a long time: far below the threshold.
    let t = CALIBRATION_HOLD_DURATION_MS;
    for (let i = 0; i < 400 && w.log.perf.length < 1; i++) w.scheduler.emit((t += 83));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.log.perf[0]).toBe('reduce-resolution');
    expect(w.log.opened.at(-1)).toEqual({ width: 480, height: 360, fps: 30 });
    expect(w.log.stopped).toBe(1); // the old stream was released
    for (let i = 0; i < 400 && w.log.perf.length < 2; i++) w.scheduler.emit((t += 83));
    expect(w.log.perf).toEqual(['reduce-resolution', 'face-every-second-frame']);
  });
});

describe('no video or landmarks leave the browser (Req 1.6)', () => {
  it('the tracker code has no network, socket or beacon calls', () => {
    const dir = new URL('.', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files).toEqual(expect.arrayContaining(['tracker.ts', 'camera.ts', 'frameLoop.ts', 'landmarkers.ts', 'convert.ts']));
    for (const f of files) {
      const code = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*')).join('\n');
      expect(code, f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|\bnew Image\b/);
    }
  });
});

// ---- hand-overlap-tracking, task 1: bug-condition tests (expected failures until the fix, tasks 4 to 5) ----
// These were expected failures before the tracker fix (task 4) and are normal tests now.
describe('hand-overlap-tracking: hands in the tracker pipeline', () => {
  const handConfig: TrackerConfig = { declared: ['hands'], mode: 'hand', nonCameraPath: false };

  async function activeHandTracker() {
    const w = world();
    const t = w.make(handConfig);
    t.launch();
    await t.confirmCamera();
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    return { w, t };
  }

  const liveHands = (w: ReturnType<typeof world>): HandResultLike => w.results.hands;
  const duplicateLabels = (hands: HandResultLike): HandResultLike => ({ ...hands, handedness: hands.handedness.map(() => [{ categoryName: 'Left', score: 0.99 }]) });
  const pauses = (w: ReturnType<typeof world>) => w.log.effects.filter((e) => e.type === 'pause').length;

  // Defects 1.1 and 1.2: duplicate labels drop both hands, so 300 ms later the gate pauses although both hands are in view.
  it('1.3: a second of duplicate-label frames (overlapping hands) never pauses the lesson', async () => {
    const { w, t } = await activeHandTracker();
    const live = liveHands(w);
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.results.hands = duplicateLabels(live);
    for (let i = 0; i < 31; i++) {
      w.scheduler.emit((now += 33));
      expect(t.state().phase).toBe('Active');
    }
    w.results.hands = live;
    for (let i = 0; i < 10; i++) w.scheduler.emit((now += 33));
    expect(pauses(w)).toBe(0);
    expect(t.state().phase).toBe('Active');
  });

  // Guard, not a reproduction: a gap under HAND_HOLD_MS is also under the 300 ms debounce, so it passes today and after the fix.
  it('1.3 guard: a hand missing for HAND_HOLD_MS - 1 ms does not pause', async () => {
    const { w, t } = await activeHandTracker();
    const live = liveHands(w);
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.scheduler.emit((now += 33));
    const lastLive = now;
    w.results.hands = NO_HANDS;
    while (now + 33 < lastLive + HAND_HOLD_MS - 1) {
      w.scheduler.emit((now += 33));
      expect(t.state().phase).toBe('Active');
    }
    w.results.hands = live;
    for (let i = 0; i < 5; i++) w.scheduler.emit((now += 33));
    expect(pauses(w)).toBe(0);
  });

  // Unchanged loss path (requirement 3.2): a gap of HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS + 1 ms pauses, today and after the fix.
  it('1.3 boundary: a hand missing for HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS + 1 ms pauses', async () => {
    const { w, t } = await activeHandTracker();
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.scheduler.emit((now += 33));
    const lastLive = now;
    w.results.hands = NO_HANDS;
    while (now < lastLive + HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS + 1 + 33) w.scheduler.emit((now += 33));
    expect(pauses(w)).toBe(1);
    expect(t.state().phase).toBe('Paused');
  });

  // P-H3. Pure gaps shorter than HAND_HOLD_MS pass today (they are under the debounce). The cases that fail today are the ones
  // where the gap follows duplicate-label frames (up to 2 s of overlap), which is the real-world shape of the bug.
  it('P-H3: a hand gap shorter than HAND_HOLD_MS never enters Paused_State, also after sustained overlap', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          fps: fc.integer({ min: 20, max: 30 }),
          jitter: fc.array(fc.integer({ min: -3, max: 3 }), { minLength: 200, maxLength: 200 }),
          overlapMs: fc.integer({ min: 0, max: 2000 }),
          liveFrames: fc.integer({ min: 2, max: 8 }),
          gapFrames: fc.integer({ min: 1, max: 3 }),
          recoverFrames: fc.integer({ min: 3, max: 10 }),
        }),
        async ({ fps, jitter, overlapMs, liveFrames, gapFrames, recoverFrames }) => {
          const { w, t } = await activeHandTracker();
          const live = liveHands(w);
          const dt = Math.round(1000 / fps);
          let now = CALIBRATION_HOLD_DURATION_MS;
          let j = 0;
          const next = () => (now += dt + (jitter[j++ % jitter.length] ?? 0));
          const step = (hands: HandResultLike) => {
            w.results.hands = hands;
            const at = next();
            w.scheduler.emit(at);
            expect(t.state().phase).toBe('Active');
            return at;
          };
          const overlapFrames = Math.floor(overlapMs / dt);
          for (let i = 0; i < overlapFrames; i++) step(duplicateLabels(live));
          let lastLive = now;
          for (let i = 0; i < liveFrames; i++) lastLive = step(live);
          for (let i = 0; i < gapFrames; i++) step(NO_HANDS);
          const resumedAt = step(live);
          fc.pre(resumedAt - lastLive < HAND_HOLD_MS);
          for (let i = 0; i < recoverFrames; i++) step(live);
          expect(pauses(w)).toBe(0);
        },
      ),
    );
  });
});

// ---- hand-overlap-tracking, task 2.3: the loss path is unchanged (pass before and after the fix; requirements 3.2, 3.4) ----
describe('hand-overlap-tracking: the loss and resume path is unchanged', () => {
  const handConfig: TrackerConfig = { declared: ['hands'], mode: 'hand', nonCameraPath: false };
  const STEP = 33;

  async function active(config: TrackerConfig) {
    const w = world();
    const t = w.make(config);
    t.launch();
    await t.confirmCamera();
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    return { w, t };
  }
  const count = (w: ReturnType<typeof world>, type: GateEffect['type']) => w.log.effects.filter((e) => e.type === type).length;

  it('a hand missing for HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS + 1 ms or longer always pauses, once, and no frame is delivered once it is paused', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS + 1, max: 3000 }), async (missingMs) => {
        const { w, t } = await active(handConfig);
        let now = CALIBRATION_HOLD_DURATION_MS;
        w.scheduler.emit((now += STEP));
        const lastLive = now;
        const deliveredBefore = w.log.delivered.length;
        w.results.hands = NO_HANDS;
        while (now < lastLive + missingMs + STEP) w.scheduler.emit((now += STEP));
        expect(t.state().phase).toBe('Paused');
        expect(count(w, 'pause')).toBe(1);
        // Frames delivered after the loss started: none that came after the pause (frames inside the grace period may exist after the fix).
        expect(w.log.delivered.length - deliveredBefore).toBeLessThanOrEqual(Math.ceil((HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS) / STEP) + 1);
        const deliveredAtPause = w.log.delivered.length;
        w.scheduler.emit((now += STEP));
        expect(w.log.delivered.length).toBe(deliveredAtPause);
      }),
    );
  });

  it('after a pause, the lesson resumes only after RESUME_HOLD_DURATION_MS of good frames', async () => {
    const { w, t } = await active(handConfig);
    const live = w.results.hands;
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.results.hands = NO_HANDS;
    for (let i = 0; i < 60; i++) w.scheduler.emit((now += STEP));
    expect(t.state().phase).toBe('Paused');
    w.results.hands = live;
    const firstGood = (now += STEP);
    w.scheduler.emit(firstGood);
    while (now + STEP - firstGood < RESUME_HOLD_DURATION_MS) {
      w.scheduler.emit((now += STEP));
      expect(t.state().phase).toBe('Paused');
      expect(count(w, 'resume')).toBe(0);
    }
    w.scheduler.emit((now += STEP));
    expect(now - firstGood).toBeGreaterThanOrEqual(RESUME_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    expect(count(w, 'resume')).toBe(1);
  });

  it('a gap in the good frames restarts the resume hold', async () => {
    const { w, t } = await active(handConfig);
    const live = w.results.hands;
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.results.hands = NO_HANDS;
    for (let i = 0; i < 60; i++) w.scheduler.emit((now += STEP));
    expect(t.state().phase).toBe('Paused');
    w.results.hands = live;
    for (let i = 0; i < 10; i++) w.scheduler.emit((now += STEP)); // about 330 ms of good frames
    w.results.hands = NO_HANDS;
    w.scheduler.emit((now += STEP));
    w.results.hands = live;
    for (let i = 0; i < 10; i++) w.scheduler.emit((now += STEP)); // again about 330 ms: still under the hold, because the run restarted
    expect(t.state().phase).toBe('Paused');
  });

  it('low shoulder visibility pauses the lesson and no frame is delivered while it lasts', async () => {
    const { w, t } = await active(bodyConfig);
    let now = CALIBRATION_HOLD_DURATION_MS;
    w.scheduler.emit((now += STEP));
    expect(w.log.delivered.length).toBeGreaterThan(0);
    const delivered = w.log.delivered.length;
    w.results.pose = { landmarks: [goodPose.landmarks[0]!.map((p) => ({ ...p, visibility: 0.2 }))] };
    for (let i = 0; i < 20; i++) w.scheduler.emit((now += STEP));
    expect(t.state().phase).toBe('Paused');
    expect(count(w, 'pause')).toBe(1);
    expect(w.log.delivered.length).toBeLessThanOrEqual(delivered + Math.ceil(LOSS_DEBOUNCE_WINDOW_MS / STEP));
    const atPause = w.log.delivered.length;
    for (let i = 0; i < 10; i++) w.scheduler.emit((now += STEP));
    expect(w.log.delivered.length).toBe(atPause);
  });
});


describe('camera stream for the preview (visual-design 5.2)', () => {
  it('stream() is null before the camera opens, the open stream while tracking, and null after leave', async () => {
    const w = world();
    const t = w.make(bodyConfig);
    expect(t.stream?.()).toBeNull();
    t.launch();
    await t.confirmCamera();
    expect(t.stream?.()).toBe(fakeStream);
    expect(w.log.opened).toHaveLength(1); // the preview never opens a camera of its own
    t.leave();
    expect(t.stream?.()).toBeNull();
  });
});

// ---- first-run-fixes, tasks 1.3 and 4.3: the tracker is told which hands the item needs ----
describe('first-run-fixes: required hands per item in the tracker', () => {
  const handConfig: TrackerConfig = { declared: ['hands'], mode: 'hand', nonCameraPath: false };

  // Reproduction of first-run-fixes 1.5, 1.6, a normal test since task 4.3. The fake's first hand is the learner's right hand (the image's left, labelled
  // with `realLabel('right')`; camera-mirror-fix 3.3 removed the old swap), so dropping it loses the anatomical right hand while the left stays live.
  it('an item that needs only the left hand is not paused when the right hand is lost for two seconds', async () => {
    const w = world();
    const t = w.make(handConfig);
    t.launch();
    await t.confirmCamera();
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    t.setRequiredHands?.(['left']);
    const both = w.results.hands;
    w.results.hands = { landmarks: [both.landmarks[1] ?? []], handedness: [both.handedness[1] ?? []] };
    let now = CALIBRATION_HOLD_DURATION_MS;
    for (let i = 0; i < 60; i++) w.scheduler.emit((now += 33));
    expect(w.log.effects.filter((e) => e.type === 'pause')).toHaveLength(0);
    expect(t.state().phase).toBe('Active');
  });

  // Decision 7 of design.md: frame confidence is the minimum over the Required_Parts, so a weak hand that is not required must not lower it.
  // The fake's first hand is the learner's right hand; a handedness score of 0.3 gives it a part confidence of 0.3 (hand mode places two hands by position).
  async function weakRightHand(setHands: boolean) {
    const w = world();
    const t = w.make(handConfig);
    t.launch();
    await t.confirmCamera();
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    expect(t.state().phase).toBe('Active');
    if (setHands) t.setRequiredHands?.(['left']);
    const both = w.results.hands;
    w.results.hands = { landmarks: both.landmarks, handedness: [[{ categoryName: realLabel('right'), score: 0.3 }], both.handedness[1] ?? []] };
    let now = CALIBRATION_HOLD_DURATION_MS;
    for (let i = 0; i < 60; i++) w.scheduler.emit((now += 33));
    return { w, t };
  }

  it('a weak right hand pauses the lesson while it is required (guard, passes before and after)', async () => {
    const { w, t } = await weakRightHand(false);
    expect(w.log.effects.filter((e) => e.type === 'pause')).toHaveLength(1);
    expect(t.state().phase).toBe('Paused');
  });

  it('a weak right hand that the item does not need neither lowers the frame confidence nor pauses', async () => {
    const { w, t } = await weakRightHand(true);
    expect(w.log.effects.filter((e) => e.type === 'pause')).toHaveLength(0);
    expect(t.state().phase).toBe('Active');
    expect(w.log.delivered.length).toBeGreaterThan(0);
    expect(w.log.delivered.at(-1)?.raw.confidence).toBeGreaterThanOrEqual(0.5);
  });

  it('setRequiredHands(undefined) goes back to the App list, and setRequiredHands tells the gate the new parts', async () => {
    const w = world();
    const t = w.make(handConfig);
    t.launch();
    await t.confirmCamera();
    w.scheduler.emit(0);
    w.scheduler.emit(CALIBRATION_HOLD_DURATION_MS);
    t.setRequiredHands?.(['right']);
    expect(t.state().required).toEqual(['rightHand']);
    t.setRequiredHands?.(undefined);
    expect(t.state().required).toEqual(['leftHand', 'rightHand']);
  });
});

// ---- camera-mirror-fix, task 1.2: bug 2, "I lost your right hand" while the right hand is held up ---------------------------------------------
describe('camera-mirror-fix: the required right hand is seen as the right hand', () => {
  // repro of (fixed by task 3.3) camera-mirror-fix 1.5. Calibrate with both real hands, lose them for longer than HAND_CONTINUITY_MAX_AGE_MS so continuity cannot help, then hold
  // up the real right hand alone. With no pose wrist the label decides, and today it swaps, so the right hand never counts and the lesson stays paused.
  it('a real right hand held up alone resumes the lesson (requiredHands: right)', async () => {
    const w = world();
    const t = w.make({ declared: ['hands'], mode: 'hand', requiredHands: ['right'], nonCameraPath: false });
    t.launch();
    await t.confirmCamera();
    const both = handResultOfSynthetic(syntheticHand('right', 0.2, 0.6), syntheticHand('left', 0.8, 0.6));
    w.results.hands = both;
    let now = 0;
    w.scheduler.emit(now);
    w.scheduler.emit((now = CALIBRATION_HOLD_DURATION_MS));
    expect(t.state().phase).toBe('Active');
    w.results.hands = NO_HANDS;
    for (let i = 0; i < 45; i++) w.scheduler.emit((now += 33)); // about 1.5 s with no hand: paused
    expect(t.state().phase).toBe('Paused');
    w.results.hands = handResultOfSynthetic(syntheticHand('right', 0.2, 0.6));
    for (let i = 0; i < 45; i++) w.scheduler.emit((now += 33));
    expect(t.state().phase).toBe('Active');
  });
});

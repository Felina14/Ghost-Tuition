import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALIBRATION_HOLD_DURATION_MS, LOSS_DEBOUNCE_WINDOW_MS } from '../constants';
import type { GateEffect } from '../gate/gate';
import type { LandmarkerName } from '../types/frame';
import { classifyCameraError, createWatchdog, type CameraConstraints, type CameraHandle, type CameraSource, type FrameScheduler, type TimerHost } from './camera';
import { createFrameLoop } from './frameLoop';
import type { FaceResultLike, HandResultLike, LandmarkerFactory, PoseResultLike } from './landmarkers';
import { createTracker, type TrackerConfig } from './tracker';
import { createGateRunner, type DeliveredFrame } from './runner';
import { setDiagnosticSink } from '../diagnostic';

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

function world(opts: { camera?: 'ok' | 'denied' | 'none' | 'broken'; modelsFail?: boolean } = {}) {
  const log = { opened: [] as CameraConstraints[], stopped: 0, created: [] as string[], closed: [] as string[], effects: [] as GateEffect[], delivered: [] as DeliveredFrame[], errors: [] as string[], perf: [] as string[] };
  const results: { pose: PoseResultLike; hands: HandResultLike; face: FaceResultLike } = {
    pose: goodPose,
    hands: { landmarks: [handPts, handPts.map((p) => ({ ...p, x: p.x + 0.3 }))], handedness: [[{ categoryName: 'Left', score: 0.95 }], [{ categoryName: 'Right', score: 0.95 }]] },
    face: { faceLandmarks: [Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.3, z: 0 }))] },
  };
  const camera: CameraSource = {
    async open(c) {
      log.opened.push(c);
      if (opts.camera === 'denied') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      if (opts.camera === 'none') throw Object.assign(new Error('none'), { name: 'NotFoundError' });
      if (opts.camera === 'broken') throw Object.assign(new Error('busy'), { name: 'NotReadableError' });
      const h: CameraHandle = { video: fakeVideo, stop: () => void log.stopped++ };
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
      required: ['leftShoulder', 'rightShoulder'],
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
      required: ['leftShoulder', 'rightShoulder'],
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
      required: ['head'],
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

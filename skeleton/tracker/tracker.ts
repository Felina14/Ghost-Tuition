import { DEGRADED_FACE_FRAME_STRIDE } from '../constants';
import type { GateEffect, GateState } from '../gate/gate';
import type { LandmarkFrame, LandmarkerName, NormalisationMode, Side } from '../types/frame';
import { classifyCameraError, createWatchdog, DEFAULT_CAMERA, type CameraHandle, type CameraSource, type FrameScheduler, type TimerHost } from './camera';
import { requiredParts } from './confidence';
import { createFrameLoop, type FrameLoop } from './frameLoop';
import { currentFps, EMPTY_METER, INITIAL_LADDER, ladderStep, recordFrame, type DegradeAction } from './fps';
import { createLandmarkers, type LandmarkerFactory, type Landmarkers } from './landmarkers';
import { createGateRunner, type DeliveredFrame } from './runner';

export interface TrackerConfig {
  readonly declared: readonly LandmarkerName[];
  readonly mode: NormalisationMode;
  readonly requiredHands?: readonly Side[];
  /** The pen hand of an App with the `air` input. It is added to the Required_Parts (Req 3.8). */
  readonly penHand?: Side;
  /** True when the App has a path that needs no camera. */
  readonly nonCameraPath: boolean;
}

export interface TrackerDeps {
  readonly camera: CameraSource;
  readonly factory: LandmarkerFactory;
  readonly makeScheduler: (video: HTMLVideoElement) => FrameScheduler;
  readonly timers: TimerHost;
  /** Same time base as the frame timestamps (performance.now in the browser). */
  readonly now: () => number;
  /** Raw and normalised frame together, only while the gate is Active (Req 1.7, 5.2). */
  readonly onDeliver: (frame: DeliveredFrame) => void;
  /** Gate effects other than deliver: explanation, permission, ready, pause, resume, announce, unavailable. */
  readonly onGateEffect: (effect: GateEffect, state: GateState) => void;
  /** The tracking models could not be loaded. The gate returns to Idle so the learner is not stuck. */
  readonly onError?: (kind: 'models', message: string) => void;
  /** Every Raw_Frame, delivered or not: the Avatar draws the learner from it and the calibration view shows part status. */
  readonly onRawFrame?: (frame: LandmarkFrame) => void;
  /** The degradation ladder stepped down: show the performance-mode indicator. */
  readonly onPerformanceMode?: (action: DegradeAction) => void;
}

export interface Tracker {
  /** Shows the camera explanation (state Explaining). */
  launch(): void;
  /** The learner confirmed the explanation: request permission, load models, start tracking. */
  confirmCamera(): Promise<void>;
  /** Stops all camera tracks and closes every landmarker (Req 2.5). */
  leave(): void;
  state(): GateState;
  /** The open camera stream for the decorative preview, or null before the camera opens and after leave. Optional for fakes. */
  stream?(): MediaStream | null;
  /**
   * The hands the current item needs (`undefined`: the App's own list, as at launch). The Required_Parts are recomputed with them, frame confidence uses them from the next
   * frame, and the gate is told. The hold, label resolution and overlap flags are not touched. Optional for fakes.
   */
  setRequiredHands?(hands: readonly Side[] | undefined): void;
}

/**
 * The browser Tracker: camera, landmarkers, frame loop, FPS ladder, watchdog and the session gate.
 * Video and landmarks stay in this process. The only network traffic is the model download done by
 * MediaPipe itself (Req 1.6).
 */
export function createTracker(config: TrackerConfig, deps: TrackerDeps): Tracker {
  // The Required_Parts follow the current item: the frame loop reads them for every frame (frame confidence) and the gate is told when they change.
  let required = requiredParts(config.declared, config.requiredHands, config.mode, config.penHand);
  const faceDeclared = config.declared.includes('face');
  let handle: CameraHandle | null = null;
  let landmarkers: Landmarkers | null = null;
  let loop: FrameLoop | null = null;
  let left = false;
  let faceStride = 1;
  let meter = EMPTY_METER;
  let ladder = INITIAL_LADDER;
  let reopening = false;

  const watchdog = createWatchdog(deps.timers, deps.now, (t) => runner.dispatch({ kind: 'tick', t }));
  const runner = createGateRunner({
    mode: config.mode,
    onDeliver: deps.onDeliver,
    onEffect: deps.onGateEffect,
  });

  function startLoop(): void {
    if (!handle || !landmarkers) return;
    const current = handle;
    loop = createFrameLoop({
      getVideo: () => current.video,
      scheduler: deps.makeScheduler(current.video),
      landmarkers,
      declared: config.declared,
      required: () => required,
      onFrame: (raw) => {
        watchdog.noteFrame(raw.t);
        deps.onRawFrame?.(raw);
        runner.frame(raw);
        meter = recordFrame(meter, raw.t);
        const r = ladderStep(ladder, raw.t, currentFps(meter, raw.t), faceDeclared);
        ladder = r.state;
        if (r.action) {
          meter = EMPTY_METER; // judge the next rung on fresh data
          deps.onPerformanceMode?.(r.action);
          void degrade(r.action);
        }
      },
    });
    loop.setFaceStride(faceStride);
    loop.start();
  }

  async function degrade(action: DegradeAction): Promise<void> {
    if (action.type === 'face-every-second-frame') {
      faceStride = DEGRADED_FACE_FRAME_STRIDE;
      loop?.setFaceStride(faceStride);
      return;
    }
    if (reopening || left) return;
    reopening = true;
    loop?.stop();
    handle?.stop();
    try {
      handle = await deps.camera.open({ ...DEFAULT_CAMERA, width: action.width, height: action.height });
      if (left) handle.stop();
      else startLoop();
    } catch {
      // The old stream is gone and the new one failed: end the session cleanly.
      tracker.leave();
    } finally {
      reopening = false;
    }
  }

  const tracker: Tracker = {
    launch() {
      runner.dispatch({ kind: 'launch', needsTracking: true, required, nonCameraPath: config.nonCameraPath });
    },
    async confirmCamera() {
      runner.dispatch({ kind: 'confirmCamera' });
      let opened: CameraHandle;
      try {
        opened = await deps.camera.open(DEFAULT_CAMERA);
      } catch (error) {
        if (left) return;
        // Any camera that cannot be opened but was not refused is reported as not available.
        runner.dispatch({ kind: classifyCameraError(error) === 'denied' ? 'cameraDenied' : 'noCamera' });
        return;
      }
      if (left) {
        opened.stop();
        return;
      }
      handle = opened;
      let created: Landmarkers;
      try {
        created = await createLandmarkers(config.declared, deps.factory);
      } catch (error) {
        opened.stop();
        handle = null;
        deps.onError?.('models', error instanceof Error ? error.message : String(error));
        if (!left) runner.dispatch({ kind: 'noCamera' });
        return;
      }
      if (left) {
        created.closeAll();
        opened.stop();
        return;
      }
      landmarkers = created;
      runner.dispatch({ kind: 'cameraGranted' });
      watchdog.start();
      startLoop();
    },
    leave() {
      if (left) return;
      left = true;
      loop?.stop();
      watchdog.stop();
      handle?.stop();
      landmarkers?.closeAll();
      runner.dispatch({ kind: 'leave' });
    },
    state: () => runner.state(),
    setRequiredHands(hands) {
      if (left) return;
      required = requiredParts(config.declared, hands ?? config.requiredHands, config.mode, config.penHand);
      runner.dispatch({ kind: 'setRequired', required });
    },
    stream: () => (left ? null : (handle?.stream ?? null)),
  };
  return tracker;
}

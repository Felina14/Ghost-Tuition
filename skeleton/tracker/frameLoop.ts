import { DEGRADED_FACE_FRAME_STRIDE } from '../constants';
import { diagnostic } from '../diagnostic';
import type { LandmarkFrame, LandmarkerName, RequiredPartName } from '../types/frame';
import type { FrameScheduler } from './camera';
import { createFrameConverter } from './convert';
import type { FaceResultLike, HandResultLike, Landmarkers, PoseResultLike } from './landmarkers';

export interface FrameLoopDeps {
  readonly getVideo: () => HTMLVideoElement;
  readonly scheduler: FrameScheduler;
  readonly landmarkers: Landmarkers;
  readonly declared: readonly LandmarkerName[];
  /** The Required_Parts now. A getter, because the Tracker changes them when the item changes; it is read for every frame. */
  readonly required: () => readonly RequiredPartName[];
  /** Called with every Raw_Frame. The Tracker hands it to the gate. */
  readonly onFrame: (frame: LandmarkFrame) => void;
}

export interface FrameLoop {
  start(): void;
  stop(): void;
  /** 1 = every frame, 2 = every second frame (last rung of the degradation ladder). */
  setFaceStride(stride: number): void;
}

/**
 * The detection loop (design.md, "Frame loop"). Each camera frame runs the declared landmarkers in
 * sequence with one monotonic timestamp, converts the results and hands the Raw_Frame on. While a
 * frame is being processed, further camera frames are dropped, not queued. A detector that throws
 * counts as "nothing detected" for that frame and is reported once.
 */
export function createFrameLoop(deps: FrameLoopDeps): FrameLoop {
  let running = false;
  let busy = false;
  let handle: number | null = null;
  let lastT = -Infinity;
  let faceStride = 1;
  let frameNo = 0;
  let lastFace: FaceResultLike | undefined;
  const reported = new Set<string>();
  const convert = createFrameConverter(); // one per loop, so a restarted loop starts with no held hands

  const safe = <T>(kind: string, run: () => T): T | undefined => {
    try {
      return run();
    } catch (error) {
      if (!reported.has(kind)) {
        reported.add(kind);
        diagnostic('tracker', kind, `detection failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      return undefined;
    }
  };

  const onCallback = (nowMs: number): void => {
    handle = null;
    if (!running) return;
    if (!busy) {
      busy = true;
      try {
        const video = deps.getVideo();
        const t = Math.max(lastT + 1, nowMs); // detectForVideo needs strictly increasing timestamps
        lastT = t;
        const { landmarkers } = deps;
        const pose: PoseResultLike | undefined = landmarkers.pose ? safe('pose', () => landmarkers.pose!.detectForVideo(video, t)) : undefined;
        const hands: HandResultLike | undefined = landmarkers.hands ? safe('hands', () => landmarkers.hands!.detectForVideo(video, t)) : undefined;
        let face: FaceResultLike | undefined;
        if (landmarkers.face) {
          if (faceStride <= 1 || frameNo % faceStride === 0 || lastFace === undefined) {
            face = safe('face', () => landmarkers.face!.detectForVideo(video, t));
            lastFace = face;
          } else face = lastFace; // carried forward; the frame still counts toward the rate
        }
        frameNo++;
        const aspect = video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 4 / 3;
        deps.onFrame(convert({ t, aspect, declared: deps.declared, required: deps.required(), pose, hands, face }));
      } finally {
        busy = false;
      }
    }
    if (running) handle = deps.scheduler.request(onCallback);
  };

  return {
    start() {
      if (running) return;
      running = true;
      handle = deps.scheduler.request(onCallback);
    },
    stop() {
      running = false;
      if (handle !== null) deps.scheduler.cancel(handle);
      handle = null;
    },
    setFaceStride(stride) {
      faceStride = Math.max(1, Math.min(stride, DEGRADED_FACE_FRAME_STRIDE));
    },
  };
}

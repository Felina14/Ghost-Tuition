import {
  HAND_MIN_DETECTION_CONFIDENCE,
  HAND_MIN_PRESENCE_CONFIDENCE,
  HAND_MIN_TRACKING_CONFIDENCE,
  HAND_NUM_HANDS,
  MP_MIN_DETECTION_CONFIDENCE,
  MP_MIN_TRACKING_CONFIDENCE,
} from '../constants';
import { diagnostic } from '../diagnostic';
import type { LandmarkerName } from '../types/frame';
import type { ModelUrls } from './config';

export type Delegate = 'GPU' | 'CPU';

/** The slice of a MediaPipe landmark that the Tracker reads. */
export interface NormalizedLandmarkLike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly visibility?: number;
}
export interface CategoryLike {
  readonly categoryName: string;
  readonly score: number;
}
export interface PoseResultLike {
  readonly landmarks: readonly (readonly NormalizedLandmarkLike[])[];
}
export interface HandResultLike {
  readonly landmarks: readonly (readonly NormalizedLandmarkLike[])[];
  readonly handedness: readonly (readonly CategoryLike[])[];
}
export interface FaceResultLike {
  readonly faceLandmarks: readonly (readonly NormalizedLandmarkLike[])[];
}

export interface Closable {
  close(): void;
}
export interface PoseDetector extends Closable {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): PoseResultLike;
}
export interface HandDetector extends Closable {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): HandResultLike;
}
export interface FaceDetector extends Closable {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceResultLike;
}

/** Creates one landmarker of each kind. Tests supply a fake; the browser uses `createMediaPipeFactory`. */
export interface LandmarkerFactory {
  createPose(delegate: Delegate): Promise<PoseDetector>;
  createHands(delegate: Delegate): Promise<HandDetector>;
  createFace(delegate: Delegate): Promise<FaceDetector>;
}

export interface Landmarkers {
  readonly pose?: PoseDetector;
  readonly hands?: HandDetector;
  readonly face?: FaceDetector;
  /** Closes every landmarker that was created (Req 2.5). Safe to call twice. */
  closeAll(): void;
}

/** GPU first, CPU if creation throws (design.md). */
async function withFallback<T>(kind: string, create: (d: Delegate) => Promise<T>): Promise<T> {
  try {
    return await create('GPU');
  } catch (error) {
    diagnostic('tracker', kind, `GPU delegate failed, falling back to CPU: ${error instanceof Error ? error.message : String(error)}`);
    return create('CPU');
  }
}

/**
 * Creates exactly the declared landmarkers and no others (Req 1.2). If one cannot be created, the
 * ones already created are closed and the error is rethrown.
 */
export async function createLandmarkers(declared: readonly LandmarkerName[], factory: LandmarkerFactory): Promise<Landmarkers> {
  const made: { pose?: PoseDetector; hands?: HandDetector; face?: FaceDetector } = {};
  let closed = false;
  const closeAll = (): void => {
    if (closed) return;
    closed = true;
    for (const d of [made.pose, made.hands, made.face]) {
      try {
        d?.close();
      } catch (error) {
        diagnostic('tracker', 'close', error instanceof Error ? error.message : String(error));
      }
    }
  };
  try {
    const kinds = new Set(declared);
    if (kinds.has('pose')) made.pose = await withFallback('pose', (d) => factory.createPose(d));
    if (kinds.has('hands')) made.hands = await withFallback('hands', (d) => factory.createHands(d));
    if (kinds.has('face')) made.face = await withFallback('face', (d) => factory.createFace(d));
  } catch (error) {
    closeAll();
    throw error;
  }
  return { ...made, closeAll };
}

type TasksVision = typeof import('@mediapipe/tasks-vision');

/** The slice of the interactive segmenter that tap-to-cut reads (photo-run). `segment` calls back synchronously and the mask data is only valid inside the callback. */
export interface InteractiveSegmenterLike {
  segment(image: TexImageSource, roi: { keypoint: { x: number; y: number } }, callback: (result: { confidenceMasks?: readonly MaskLike[] }) => void): void;
  close(): void;
}
export interface MaskLike {
  readonly width: number;
  readonly height: number;
  hasFloat32Array(): boolean;
  getAsFloat32Array(): Float32Array;
  hasUint8Array(): boolean;
  getAsUint8Array(): Uint8Array;
  close(): void;
}

/** The landmarker factory plus the interactive segmenter, which shares the same wasm fileset. */
export interface MediaPipeFactory extends LandmarkerFactory {
  /** Creates the interactive segmenter (photo-run Req 1.1, 1.2). It uses the model URL `urls.segmenter`. */
  createSegmenter(delegate: Delegate): Promise<InteractiveSegmenterLike>;
}

/**
 * The real factory. Options follow @mediapipe/tasks-vision 1.2.3 (checked against the package's
 * type definitions and Google's Web docs): runningMode "VIDEO", one pose, HAND_NUM_HANDS hands, one
 * face, no blendshapes and no transformation matrices. One shared FilesetResolver. The package is
 * loaded with a dynamic import, so Node tests never load it.
 *
 * The hand options are their own named constants (HAND_*), tuned for hands that meet or overlap; the
 * docs findings and the reasons are in .kiro/specs/hand-overlap-tracking/design.md, "MediaPipe docs
 * findings". Pose and face keep the shared MP_MIN_* defaults.
 */
export function createMediaPipeFactory(urls: ModelUrls, load: () => Promise<TasksVision> = () => import('@mediapipe/tasks-vision')): MediaPipeFactory {
  let fileset: Promise<Awaited<ReturnType<TasksVision['FilesetResolver']['forVisionTasks']>>> | undefined;
  const resolver = async () => {
    const mp = await load();
    fileset ??= mp.FilesetResolver.forVisionTasks(urls.wasmBase);
    return { mp, fs: await fileset };
  };
  return {
    async createSegmenter(delegate) {
      const { mp, fs } = await resolver();
      // Checked against @mediapipe/tasks-vision 1.2.3: InteractiveSegmenterLegacy takes a keypoint ROI and returns confidence masks.
      return mp.InteractiveSegmenterLegacy.createFromOptions(fs, {
        baseOptions: { modelAssetPath: urls.segmenter, delegate },
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      }) as unknown as Promise<InteractiveSegmenterLike>;
    },
    async createPose(delegate) {
      const { mp, fs } = await resolver();
      return mp.PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: urls.pose, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: MP_MIN_DETECTION_CONFIDENCE,
        minPosePresenceConfidence: MP_MIN_DETECTION_CONFIDENCE,
        minTrackingConfidence: MP_MIN_TRACKING_CONFIDENCE,
      });
    },
    async createHands(delegate) {
      const { mp, fs } = await resolver();
      return mp.HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: urls.hands, delegate },
        runningMode: 'VIDEO',
        numHands: HAND_NUM_HANDS,
        minHandDetectionConfidence: HAND_MIN_DETECTION_CONFIDENCE,
        minHandPresenceConfidence: HAND_MIN_PRESENCE_CONFIDENCE,
        minTrackingConfidence: HAND_MIN_TRACKING_CONFIDENCE,
      });
    },
    async createFace(delegate) {
      const { mp, fs } = await resolver();
      return mp.FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: urls.face, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
        minFaceDetectionConfidence: MP_MIN_DETECTION_CONFIDENCE,
        minFacePresenceConfidence: MP_MIN_DETECTION_CONFIDENCE,
        minTrackingConfidence: MP_MIN_TRACKING_CONFIDENCE,
      });
    },
  };
}

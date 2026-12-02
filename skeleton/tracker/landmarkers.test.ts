import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import {
  HAND_MIN_DETECTION_CONFIDENCE,
  HAND_MIN_PRESENCE_CONFIDENCE,
  HAND_MIN_TRACKING_CONFIDENCE,
  HAND_NUM_HANDS,
  MEDIAPIPE_VERSION,
  MP_MIN_DETECTION_CONFIDENCE,
  MP_MIN_TRACKING_CONFIDENCE,
} from '../constants';
import type { LandmarkerName } from '../types/frame';
import { DEFAULT_MODEL_URLS, resolveModelUrls } from './config';
import { createLandmarkers, createMediaPipeFactory, type Delegate, type FaceDetector, type HandDetector, type LandmarkerFactory, type PoseDetector } from './landmarkers';

function fakeFactory(opts: { gpuFails?: readonly string[]; failKind?: string } = {}) {
  const calls: string[] = [];
  const closed: string[] = [];
  const make = <T extends { close(): void }>(kind: string, d: Delegate): Promise<T> => {
    calls.push(`${kind}:${d}`);
    if (opts.failKind === kind) return Promise.reject(new Error('cannot create'));
    if (d === 'GPU' && opts.gpuFails?.includes(kind)) return Promise.reject(new Error('no gpu'));
    return Promise.resolve({ close: () => void closed.push(kind), detectForVideo: () => ({ landmarks: [], handedness: [], faceLandmarks: [] }) } as unknown as T);
  };
  const factory: LandmarkerFactory = {
    createPose: (d) => make<PoseDetector>('pose', d),
    createHands: (d) => make<HandDetector>('hands', d),
    createFace: (d) => make<FaceDetector>('face', d),
  };
  return { factory, calls, closed };
}

const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const prev = setDiagnosticSink(() => undefined);
  try {
    return await fn();
  } finally {
    setDiagnosticSink(prev);
  }
};

// P31
describe('P31 only declared landmarkers are created', () => {
  const ALL: LandmarkerName[] = ['pose', 'hands', 'face'];

  it('for every non-empty subset exactly those factories are called, once each', async () => {
    for (let mask = 1; mask < 8; mask++) {
      const declared = ALL.filter((_, i) => mask & (1 << i));
      const { factory, calls } = fakeFactory();
      const lm = await createLandmarkers(declared, factory);
      expect(calls.map((c) => c.split(':')[0]).sort()).toEqual([...declared].sort());
      expect(Object.keys(lm).filter((k) => k !== 'closeAll').sort()).toEqual([...declared].sort());
    }
  });

  it('holds for arbitrary lists with repeats and any order', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...ALL), { minLength: 1, maxLength: 6 }), async (declared) => {
        const { factory, calls } = fakeFactory();
        await createLandmarkers(declared, factory);
        return JSON.stringify(calls.map((c) => c.split(':')[0]).sort()) === JSON.stringify([...new Set(declared)].sort());
      }),
    );
  });
});

describe('landmarker factory layer', () => {
  it('tries GPU first and falls back to CPU for that kind only', async () => {
    const { factory, calls } = fakeFactory({ gpuFails: ['hands'] });
    await quiet(() => createLandmarkers(['pose', 'hands'], factory));
    expect(calls).toEqual(['pose:GPU', 'hands:GPU', 'hands:CPU']);
  });

  it('closeAll closes every created landmarker once, and twice is harmless', async () => {
    const { factory, closed } = fakeFactory();
    const lm = await createLandmarkers(['pose', 'face'], factory);
    lm.closeAll();
    lm.closeAll();
    expect(closed.sort()).toEqual(['face', 'pose']);
  });

  it('when a later landmarker cannot be created, the earlier ones are closed and the error is thrown', async () => {
    const { factory, closed } = fakeFactory({ failKind: 'face' });
    await expect(quiet(() => createLandmarkers(['pose', 'hands', 'face'], factory))).rejects.toThrow('cannot create');
    expect(closed.sort()).toEqual(['hands', 'pose']);
  });
});

describe('model URLs', () => {
  it('pins wasm to the installed package version', () => {
    const installed = JSON.parse(readFileSync(new URL('../../node_modules/@mediapipe/tasks-vision/package.json', import.meta.url), 'utf8')).version as string;
    expect(MEDIAPIPE_VERSION).toBe(installed);
    expect(DEFAULT_MODEL_URLS.wasmBase).toContain(`@${installed}/wasm`);
  });
  it('uses https model URLs and lets Vite env variables override each one', () => {
    for (const u of Object.values(DEFAULT_MODEL_URLS)) expect(u.startsWith('https://')).toBe(true);
    expect(resolveModelUrls({})).toEqual(DEFAULT_MODEL_URLS);
    const o = resolveModelUrls({ VITE_MP_WASM_BASE_URL: '/self/wasm', VITE_MP_POSE_MODEL_URL: ' /m/pose.task ', VITE_MP_FACE_MODEL_URL: '', VITE_MP_HAND_MODEL_URL: 5 });
    expect(o).toEqual({ ...DEFAULT_MODEL_URLS, wasmBase: '/self/wasm', pose: '/m/pose.task' });
    expect(resolveModelUrls({ VITE_MP_SEGMENTER_MODEL_URL: ' /m/seg.tflite ' }).segmenter).toBe('/m/seg.tflite');
    expect(DEFAULT_MODEL_URLS.segmenter).toContain('interactive_segmenter');
  });
});

// hand-overlap-tracking, task 7.1: the options handed to MediaPipe. The package is replaced by a fake that records them, so nothing is
// downloaded and no model is created.
describe('MediaPipe options passed by the real factory', () => {
  type Options = Record<string, unknown>;
  function fakePackage() {
    const seen: Record<'pose' | 'hands' | 'face', Options | undefined> = { pose: undefined, hands: undefined, face: undefined };
    const make = (kind: 'pose' | 'hands' | 'face') => ({
      createFromOptions: async (_fileset: unknown, options: Options) => {
        seen[kind] = options;
        return { close: () => undefined, detectForVideo: () => ({}) };
      },
    });
    const pkg = {
      FilesetResolver: { forVisionTasks: async () => ({}) },
      PoseLandmarker: make('pose'),
      HandLandmarker: make('hands'),
      FaceLandmarker: make('face'),
    };
    return { seen, load: async () => pkg as unknown as typeof import('@mediapipe/tasks-vision') };
  }

  it('creates the interactive segmenter from the pinned model URL with confidence masks and the shared fileset (photo-run Req 1.1, 1.2)', async () => {
    let options: Options | undefined;
    let filesets = 0;
    const pkg = {
      FilesetResolver: { forVisionTasks: async () => (filesets++, {}) },
      InteractiveSegmenterLegacy: { createFromOptions: async (_f: unknown, o: Options) => ((options = o), { close: () => undefined }) },
      HandLandmarker: { createFromOptions: async () => ({ close: () => undefined }) },
    };
    const load = async () => pkg as unknown as typeof import('@mediapipe/tasks-vision');
    const factory = createMediaPipeFactory(DEFAULT_MODEL_URLS, load);
    await factory.createSegmenter('CPU');
    await factory.createHands('CPU');
    expect(options).toEqual({ baseOptions: { modelAssetPath: DEFAULT_MODEL_URLS.segmenter, delegate: 'CPU' }, outputConfidenceMasks: true, outputCategoryMask: false });
    expect(filesets).toBe(1);
  });

  it('gives hands their own named options', async () => {
    const { seen, load } = fakePackage();
    await createMediaPipeFactory(DEFAULT_MODEL_URLS, load).createHands('GPU');
    expect(seen.hands).toMatchObject({
      runningMode: 'VIDEO',
      numHands: HAND_NUM_HANDS,
      minHandDetectionConfidence: HAND_MIN_DETECTION_CONFIDENCE,
      minHandPresenceConfidence: HAND_MIN_PRESENCE_CONFIDENCE,
      minTrackingConfidence: HAND_MIN_TRACKING_CONFIDENCE,
      baseOptions: { modelAssetPath: DEFAULT_MODEL_URLS.hands, delegate: 'GPU' },
    });
    expect(seen.hands).toMatchObject({ numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.3 });
  });

  it('keeps pose and face on the shared MediaPipe defaults', async () => {
    const { seen, load } = fakePackage();
    const factory = createMediaPipeFactory(DEFAULT_MODEL_URLS, load);
    await factory.createPose('CPU');
    await factory.createFace('CPU');
    expect(seen.pose).toEqual({
      baseOptions: { modelAssetPath: DEFAULT_MODEL_URLS.pose, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: MP_MIN_DETECTION_CONFIDENCE,
      minPosePresenceConfidence: MP_MIN_DETECTION_CONFIDENCE,
      minTrackingConfidence: MP_MIN_TRACKING_CONFIDENCE,
    });
    expect(seen.face).toEqual({
      baseOptions: { modelAssetPath: DEFAULT_MODEL_URLS.face, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: MP_MIN_DETECTION_CONFIDENCE,
      minFacePresenceConfidence: MP_MIN_DETECTION_CONFIDENCE,
      minTrackingConfidence: MP_MIN_TRACKING_CONFIDENCE,
    });
  });

  it('only uses option names that the installed MediaPipe package declares for the hand landmarker', () => {
    const d = readFileSync(new URL('../../node_modules/@mediapipe/tasks-vision/vision.d.ts', import.meta.url), 'utf8');
    const block = d.slice(d.indexOf('export declare interface HandLandmarkerOptions'));
    for (const name of ['numHands', 'minHandDetectionConfidence', 'minHandPresenceConfidence', 'minTrackingConfidence']) expect(block.slice(0, 2500), name).toContain(`${name}?:`);
  });
});

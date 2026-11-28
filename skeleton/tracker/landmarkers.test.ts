import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import { MEDIAPIPE_VERSION } from '../constants';
import type { LandmarkerName } from '../types/frame';
import { DEFAULT_MODEL_URLS, resolveModelUrls } from './config';
import { createLandmarkers, type Delegate, type FaceDetector, type HandDetector, type LandmarkerFactory, type PoseDetector } from './landmarkers';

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
  });
});

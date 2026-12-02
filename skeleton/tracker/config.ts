import { MEDIAPIPE_VERSION } from '../constants';

export interface ModelUrls {
  readonly wasmBase: string;
  readonly pose: string;
  readonly hands: string;
  readonly face: string;
  readonly segmenter: string;
}

/**
 * Pinned download locations (design.md, "MediaPipe Tasks Vision setup"). The wasm files come from
 * jsDelivr at the installed package version; the `.task` models come from Google's model storage
 * (pose lite, float16). Only model files are downloaded: video never leaves the browser (Req 1.6).
 */
export const DEFAULT_MODEL_URLS: ModelUrls = {
  wasmBase: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
  pose: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  hands: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  /** MediaPipe interactive segmenter ("magic touch"), for tap-to-cut on a still image. Not yet verified by a download: the dev-only check page confirms it (photo-run design.md). */
  segmenter: 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite',
};

function pick(env: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const v = env[key];
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallback;
}

/**
 * Applies Vite env overrides for self-hosting: VITE_MP_WASM_BASE_URL, VITE_MP_POSE_MODEL_URL,
 * VITE_MP_HAND_MODEL_URL, VITE_MP_FACE_MODEL_URL and VITE_MP_SEGMENTER_MODEL_URL. These are public URLs, never secrets.
 */
export function resolveModelUrls(env: Readonly<Record<string, unknown>>): ModelUrls {
  return {
    wasmBase: pick(env, 'VITE_MP_WASM_BASE_URL', DEFAULT_MODEL_URLS.wasmBase),
    pose: pick(env, 'VITE_MP_POSE_MODEL_URL', DEFAULT_MODEL_URLS.pose),
    hands: pick(env, 'VITE_MP_HAND_MODEL_URL', DEFAULT_MODEL_URLS.hands),
    face: pick(env, 'VITE_MP_FACE_MODEL_URL', DEFAULT_MODEL_URLS.face),
    segmenter: pick(env, 'VITE_MP_SEGMENTER_MODEL_URL', DEFAULT_MODEL_URLS.segmenter),
  };
}

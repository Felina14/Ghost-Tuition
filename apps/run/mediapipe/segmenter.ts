import { MEDIAPIPE_VERSION, SEGMENTER_DELEGATE } from '../constants';

type TasksVision = typeof import('@mediapipe/tasks-vision');

/** The slice of the interactive segmenter that tap-to-cut reads. `segment` calls back synchronously and the mask data is only valid inside the callback. */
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

export interface SegmenterUrls {
  readonly wasmBase: string;
  readonly model: string;
}

/**
 * Pinned download locations. The wasm files come from jsDelivr at the installed package version; the model comes from Google's
 * model storage (interactive segmenter "magic touch"). Only these files are downloaded: a photo never leaves the browser.
 */
export const DEFAULT_SEGMENTER_URLS: SegmenterUrls = {
  wasmBase: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
  model: 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite',
};

function pick(env: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const v = env[key];
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallback;
}

/** Applies Vite env overrides for self-hosting: VITE_MP_WASM_BASE_URL and VITE_MP_SEGMENTER_MODEL_URL. These are public URLs, never secrets. */
export function resolveSegmenterUrls(env: Readonly<Record<string, unknown>>): SegmenterUrls {
  return {
    wasmBase: pick(env, 'VITE_MP_WASM_BASE_URL', DEFAULT_SEGMENTER_URLS.wasmBase),
    model: pick(env, 'VITE_MP_SEGMENTER_MODEL_URL', DEFAULT_SEGMENTER_URLS.model),
  };
}

/**
 * Creates one interactive segmenter (checked against @mediapipe/tasks-vision 1.2.3: `InteractiveSegmenterLegacy` takes a keypoint
 * ROI and returns confidence masks). The package is loaded with a dynamic import, so Node tests and the first page load never load it.
 * A failed load rejects; the caller decides what to show.
 */
export async function createInteractiveSegmenter(
  urls: SegmenterUrls = resolveSegmenterUrls((import.meta as unknown as { env?: Record<string, unknown> }).env ?? {}),
  load: () => Promise<TasksVision> = () => import('@mediapipe/tasks-vision'),
): Promise<InteractiveSegmenterLike> {
  const mp = await load();
  const fs = await mp.FilesetResolver.forVisionTasks(urls.wasmBase);
  return mp.InteractiveSegmenterLegacy.createFromOptions(fs, {
    baseOptions: { modelAssetPath: urls.model, delegate: SEGMENTER_DELEGATE },
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }) as unknown as Promise<InteractiveSegmenterLike>;
}

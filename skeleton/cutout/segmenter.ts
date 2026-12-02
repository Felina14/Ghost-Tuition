import { diagnostic } from '../diagnostic';
import { resolveModelUrls } from '../tracker/config';
import { createMediaPipeFactory, type InteractiveSegmenterLike } from '../tracker/landmarkers';
import { clampTap } from './geometry';
import type { MaskData, SegmenterLike } from './types';

/**
 * Wraps the MediaPipe interactive segmenter as a SegmenterLike. The mask data is only valid inside the callback, so it is
 * copied there and the mask is closed (checked against @mediapipe/tasks-vision 1.2.3). A uint8 mask in 0..255 is scaled to 0..1.
 */
export function wrapSegmenter(inner: InteractiveSegmenterLike): SegmenterLike {
  return {
    segment(source, tap) {
      const t = clampTap(tap);
      let out: MaskData | null = null;
      inner.segment(source, { keypoint: { x: t.x, y: t.y } }, (result) => {
        const mask = result.confidenceMasks?.[0];
        if (!mask) return;
        try {
          let values: Float32Array;
          if (mask.hasFloat32Array()) values = mask.getAsFloat32Array().slice();
          else {
            const u8 = mask.getAsUint8Array();
            values = Float32Array.from(u8, (v) => (v > 1 ? v / 255 : v));
          }
          out = { width: mask.width, height: mask.height, values };
        } finally {
          mask.close();
        }
      });
      return out;
    },
    close: () => inner.close(),
  };
}

let shared: Promise<SegmenterLike> | undefined;

/**
 * The lazily created segmenter that `cutSticker` uses by default: same pinned, overridable URLs and wasm loading path as the
 * landmarkers (Req 1.2). The CPU delegate is used because a single tap-time cut does not need the GPU (design.md, Decision 4).
 */
export function sharedSegmenter(): Promise<SegmenterLike> {
  shared ??= (async () => {
    const urls = resolveModelUrls((import.meta as unknown as { env?: Record<string, unknown> }).env ?? {});
    return wrapSegmenter(await createMediaPipeFactory(urls).createSegmenter('CPU'));
  })();
  // A failed load must not be cached: the next tap tries again.
  shared.catch(() => {
    shared = undefined;
  });
  return shared;
}

/** Releases the shared segmenter (Req 1.10). Safe to call when none was created. */
export function closeSharedSegmenter(): void {
  const s = shared;
  shared = undefined;
  s?.then((seg) => seg.close()).catch((e: unknown) => diagnostic('cutout', 'segmenter', `close failed: ${e instanceof Error ? e.message : String(e)}`));
}
